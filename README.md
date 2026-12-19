# RouteForge

RouteForge is a database-free, full-stack graph pathfinding workspace built with Java 21 and Spring Boot. Create a weighted graph, select two endpoints, and visualize how Dijkstra and breadth-first search (BFS) explore the network.

The Java backend owns graph validation, graph representation, route calculation, and comparison. The frontend is a lightweight HTML/CSS/JavaScript client served by the same application. No database, Node.js build, account, API key, or external routing service is required.

## Quick start

Prerequisites: **JDK 21** (not only a JRE), internet for the initial Maven dependency download, and a modern browser. Open a terminal in this project folder.

**Windows PowerShell**

```powershell
java -version
javac -version
.\mvnw.cmd clean test
.\mvnw.cmd spring-boot:run
```

**Linux / macOS**

```bash
chmod +x mvnw
./mvnw clean test
./mvnw spring-boot:run
```

Open **http://localhost:8080**. Stop the server with Ctrl+C. If Maven is already installed, use `mvn clean test` and `mvn spring-boot:run` instead. You can also open the folder as a Maven project in IntelliJ IDEA, set Project SDK to JDK 21 and run `RouteForgeApplication`.

To build an executable JAR:

```bash
./mvnw clean package
java -jar target/routeforge-1.0.0.jar
```

On Windows use `.\mvnw.cmd clean package`. The default binding is localhost; set `PORT` to change 8080. A different `SERVER_ADDRESS` is only appropriate behind a suitably secured deployment boundary. Do not open the HTML file directly: it uses the Spring Boot REST endpoints.

## Use the workspace

- Start with the sample graph. Dijkstra returns A → B → C → F (cost 6, 3 hops); BFS returns A → F (cost 15, 1 hop).
- Click **+ Node** and then empty canvas space. The network editor also supports typed node IDs.
- Click **+ Edge**, set its weight, then select the start and end nodes on the canvas. The form is an alternative keyboard-accessible method.
- Use **Select / move** to reposition nodes. Remove nodes or edges with the adjacent × buttons. Removing a node removes its incident edges.
- Select directed or undirected mode, source, target and algorithm. **Find path** calls the solve API. **Compare both algorithms** calls the comparison API once.
- Replay the search order, or switch between the two results. Pathfinding happens in Java; the animation replays the returned visit order, not a second client-side algorithm.

Graph state lives in the open page, not on the server. Reloading resets to the sample. A disconnected graph is valid and returns no route, not an exception.

## Architecture

```text
Browser (graph editor, canvas, presentation)
  │   HTTP POST JSON
  ▼
ApiRequestFilter (bounded body)
  │
PathController (exactly two REST routes)
  │
Graph.from (validate, build immutable adjacency lists)
  │
PathfindingService (Dijkstra / BFS, local data structures)
  │
PathResult / ComparisonResult (JSON)
  ▼
Browser (visit animation, metrics, path display)
```

```text
RouteForge/
├── .github/workflows/ci.yml
├── .mvn/wrapper/maven-wrapper.properties
├── examples/requests.http
├── docs/verification.md
├── mvnw
├── mvnw.cmd
├── pom.xml
├── README.md
└── src/
    ├── main/
    │   ├── java/com/routeforge/
    │   │   ├── RouteForgeApplication.java
    │   │   ├── api/          # REST controller, request records, error mapping
    │   │   ├── config/       # request-size boundary
    │   │   └── core/         # graph, algorithms, results
    │   └── resources/
    │       ├── application.properties
    │       └── static/       # HTML, CSS, JS, favicon
    └── test/java/com/routeforge/
        ├── api/PathControllerTest.java
        └── core/PathfindingServiceTest.java
```

## REST API reference

Base URL: `http://localhost:8080/api/v1/paths`. Both endpoints accept and return JSON.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /solve | Run selected algorithm (DIJKSTRA or BFS). |
| POST | /compare | Calculate both routes using the same validated graph. |

### 1. Solve a route

Example request (`POST /api/v1/paths/solve`):

```json
{
  "graph": {
    "directed": false,
    "nodes": ["A", "B", "C"],
    "edges": [
      {"from": "A", "to": "B", "weight": 2},
      {"from": "B", "to": "C", "weight": 2},
      {"from": "A", "to": "C", "weight": 9}
    ]
  },
  "source": "A",
  "target": "C",
  "algorithm": "DIJKSTRA"
}
```

Expected HTTP 200:

```json
{
  "algorithm": "DIJKSTRA",
  "reachable": true,
  "path": ["A", "B", "C"],
  "cost": 4,
  "hops": 2,
  "visitedOrder": ["A", "B", "C"],
  "visitedCount": 3
}
```

### 2. Compare algorithms

Send the same JSON, **without** the `algorithm` field, to `POST /api/v1/paths/compare`. The response is an object with two complete PathResult objects: `dijkstra` and `bfs`. On the above graph, Dijkstra returns cost 4 and 2 hops; BFS returns cost 9 and 1 hop.

Example requests for IntelliJ HTTP Client or an equivalent REST client are in `examples/requests.http`. In Postman, select POST, enter the URL, add Content-Type application/json, then paste the request body. No authentication is required for local use.

### Request and response rules

- `directed` is a required boolean. For an undirected graph, one edge represents both directions.
- `nodes` contains 1–200 unique IDs: case-sensitive ASCII letters, digits, underscore, hyphen, 1–24 characters.
- `edges` is an array (possibly empty), max 2,000 entries. `from` and `to` must exist, self-loops and duplicate connections are rejected. Opposite-direction edges are allowed in a directed graph.
- Weights are integers from 0 to 1,000,000. Negative weights are not supported.
- `source` and `target` must exist. They may be the same.
- Unknown JSON fields and invalid types are rejected. API request bodies are limited to 256 KiB.
- `cost` is the sum of edge weights on the returned path, even for BFS. `hops` is the number of edges along that path. For unreachable targets, `reachable=false`, `path=[]`, and `cost` and `hops` are null.
- `visitedOrder` records nodes removed from the queue (BFS) or finalized from the priority queue (Dijkstra), including the source and target when reached. Stale priority queue entries are skipped. Search stops upon reaching the target. Neighbors are sorted and ties are deterministic; other equally optimal paths may exist.

| Status | Meaning |
| --- | --- |
| 200 | Successful calculation, including unreachable targets |
| 400 | Invalid graph, endpoints, missing algorithm, or invalid JSON |
| 413 | Request too large |
| 415 | Unsupported content type |

Validation error example:

```json
{"code":"INVALID_INPUT","message":"Edge weights must be integers between 0 and 1000000."}
```

## Algorithm reasoning

**BFS** explores in layers using an ArrayDeque. Every edge counts as one step, so the first discovery is a minimum-hop route. It does not minimize weighted cost.

**Dijkstra** maintains tentative distances in a map and chooses the lowest-distance candidate from a priority queue. Because weights are non-negative, after a node is finalized, its distance cannot be improved. Relaxation replaces a neighbor's distance only if strictly smaller; superseded entries are ignored. Both algorithms reconstruct the answer through predecessor links.

Let V be the number of nodes and E the input edge count (an undirected edge adds two adjacency entries). The immutable graph uses O(V + E) memory. Validation takes O(V + E) expected time with hash collections, followed by adjacency sorting (at most O(E log(E+1))). BFS search is O(V + E) time and O(V) auxiliary space; Dijkstra with lazy heap entries is O((V + E) log(E+1)) time for E ≥ 1 and O(V + E) auxiliary space. Neither result minimizes travel time on real roads: weights are user-supplied abstractions.

## Testing and code quality

Run `mvn test` or the Maven wrapper. JUnit tests cover minimum cost vs minimum hops, direction, zero-weight cycles, source equals target, invalid graphs, unreachable routes and deterministic ties. Spring MockMvc tests exercise both JSON APIs, validation, oversized bodies and static frontend serving. GitHub Actions runs the standard Maven verification build using JDK 21.

## Operational boundaries

The project is a production-style, local, educational tool, not a hosted navigation service. Each request has isolated state, bounded input and stable deterministic output. Browser edits cancel stale requests; no graph information is saved or transmitted to a third-party service. The application defaults to loopback and uses same-origin frontend/API requests. There are no CDNs or frontend package dependencies.

Before public deployment add authentication if appropriate, HTTPS, reverse-proxy timeouts and rate limits, monitoring, dependency scanning and load testing appropriate to your environment. The demo's 200-node/2,000-edge capacity is an algorithm and API boundary, not a guarantee that a dense 200-node graph will be easy to read on a small canvas.
