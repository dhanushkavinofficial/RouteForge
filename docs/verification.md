# Verification checklist

The release build was checked with OpenJDK 21, Maven 3.9.11 and the standard project POM.

## Automated Java checks

`mvn clean verify` compiles the sources, executes 17 tests, and packages the Spring Boot executable JAR. Test code lives under `src/test/java`.

## Live API smoke test

Run the JAR or `mvn spring-boot:run`, then send the two successful requests in `examples/requests.http`. Expected results:

| Endpoint | Dijkstra cost / hops | BFS cost / hops |
| --- | --- | --- |
| /api/v1/paths/solve (DIJKSTRA) | 4 / 2 | — |
| /api/v1/paths/compare | 4 / 2 | 9 / 1 |

Both endpoints were exercised over real HTTP against the running JAR.

## Browser regression checklist

In a modern Chromium browser:

1. Load the sample graph and compare both algorithms: Dijkstra cost 6 (3 hops), BFS cost 15 (1 hop).
2. Toggle to the BFS visualization: the green route is A → F.
3. Clear the graph; solve is unavailable until nodes are added.
4. Add X and Y via the form; create a directed X → Y edge of weight 3.
5. Solve X → Y (cost 3), then Y → X (no route).
6. Load the sample and add a node on empty canvas space. The node count increases.
7. Repeat comparison at a 390px-wide mobile viewport. Controls remain within the viewport.

These scenarios were exercised with a headless Chromium browser on desktop and mobile-sized viewports. The frontend also passed a JavaScript syntax check. This is not a cross-browser certification, load test or security audit.

## Release scope

The ZIP is a source distribution. It excludes generated build output and local dependency caches. Build your own JAR using the Maven instructions.
