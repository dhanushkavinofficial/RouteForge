package com.routeforge.core;

import com.routeforge.api.GraphInput;

import java.util.*;
import java.util.regex.Pattern;

/**
 * Immutable adjacency list built from a validated request.
 * Each request gets its own graph; there is no shared mutable graph state.
 */
public final class Graph {
    public static final int MAX_NODES = 200;
    public static final int MAX_EDGES = 2_000;
    public static final int MAX_WEIGHT = 1_000_000;

    private static final Pattern NODE_ID = Pattern.compile("[A-Za-z0-9_-]{1,24}");
    private final Map<String, List<Edge>> adjacency;

    public record Edge(String to, int weight) {}
    private record EdgeKey(String from, String to) {}

    private Graph(Map<String, List<Edge>> adjacency) {
        this.adjacency = adjacency;
    }

    public static Graph from(GraphInput input) {
        if (input == null || input.directed() == null || input.nodes() == null || input.edges() == null) {
            throw new InvalidGraphException("graph.directed, graph.nodes and graph.edges are required.");
        }
        if (input.nodes().isEmpty() || input.nodes().size() > MAX_NODES) {
            throw new InvalidGraphException("Provide between 1 and " + MAX_NODES + " nodes.");
        }
        if (input.edges().size() > MAX_EDGES) {
            throw new InvalidGraphException("A graph may contain at most " + MAX_EDGES + " edges.");
        }

        Map<String, List<Edge>> adjacency = new HashMap<>();
        for (String id : input.nodes()) {
            if (id == null || !NODE_ID.matcher(id).matches()) {
                throw new InvalidGraphException("Node IDs must contain 1–24 letters, digits, underscores or hyphens.");
            }
            if (adjacency.putIfAbsent(id, new ArrayList<>()) != null) {
                throw new InvalidGraphException("Duplicate node ID: " + id);
            }
        }

        Set<EdgeKey> seen = new HashSet<>();
        for (GraphInput.EdgeInput edge : input.edges()) {
            if (edge == null || !adjacency.containsKey(edge.from()) || !adjacency.containsKey(edge.to())) {
                throw new InvalidGraphException("Every edge must reference two existing nodes.");
            }
            if (edge.from().equals(edge.to())) {
                throw new InvalidGraphException("Self-loops are not supported.");
            }
            if (edge.weight() == null || edge.weight() < 0 || edge.weight() > MAX_WEIGHT) {
                throw new InvalidGraphException("Edge weights must be integers between 0 and " + MAX_WEIGHT + ".");
            }
            EdgeKey key = keyFor(edge.from(), edge.to(), input.directed());
            if (!seen.add(key)) {
                throw new InvalidGraphException("Duplicate edge: " + edge.from() + " to " + edge.to());
            }
            adjacency.get(edge.from()).add(new Edge(edge.to(), edge.weight()));
            if (!input.directed()) {
                adjacency.get(edge.to()).add(new Edge(edge.from(), edge.weight()));
            }
        }

        // Stable neighbor order makes the chosen route and visit order reproducible.
        adjacency.replaceAll((node, edges) -> {
            edges.sort(Comparator.comparing(Edge::to));
            return List.copyOf(edges);
        });
        return new Graph(Map.copyOf(adjacency));
    }

    private static EdgeKey keyFor(String from, String to, boolean directed) {
        if (!directed && from.compareTo(to) > 0) {
            return new EdgeKey(to, from);
        }
        return new EdgeKey(from, to);
    }

    public List<Edge> neighbors(String node) {
        return adjacency.get(node);
    }

    public void validateEndpoints(String source, String target) {
        if (source == null || target == null ||
                !adjacency.containsKey(source) || !adjacency.containsKey(target)) {
            throw new InvalidGraphException("Source and target must both be existing node IDs.");
        }
    }
}
