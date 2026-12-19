package com.routeforge.core;

import org.springframework.stereotype.Service;

import java.util.*;

/** Stateless implementations of minimum-cost and minimum-hop pathfinding. */
@Service
public class PathfindingService {
    private record Candidate(String node, long distance) {}
    private record Previous(String node, int weight) {}

    public PathResult solve(Graph graph, String source, String target, Algorithm algorithm) {
        graph.validateEndpoints(source, target);
        if (algorithm == null) {
            throw new InvalidGraphException("algorithm must be DIJKSTRA or BFS.");
        }
        return switch (algorithm) {
            case DIJKSTRA -> dijkstra(graph, source, target);
            case BFS -> breadthFirst(graph, source, target);
        };
    }

    public ComparisonResult compare(Graph graph, String source, String target) {
        graph.validateEndpoints(source, target);
        return new ComparisonResult(dijkstra(graph, source, target), breadthFirst(graph, source, target));
    }

    private PathResult dijkstra(Graph graph, String source, String target) {
        Map<String, Long> distances = new HashMap<>();
        Map<String, Previous> previous = new HashMap<>();
        List<String> visited = new ArrayList<>();
        PriorityQueue<Candidate> queue = new PriorityQueue<>(
                Comparator.comparingLong(Candidate::distance).thenComparing(Candidate::node));

        distances.put(source, 0L);
        queue.add(new Candidate(source, 0));
        while (!queue.isEmpty()) {
            Candidate current = queue.poll();
            // Lazy deletion: earlier queue entries may have been superseded by shorter routes.
            if (current.distance() != distances.get(current.node())) {
                continue;
            }
            visited.add(current.node());
            if (current.node().equals(target)) {
                return buildResult(Algorithm.DIJKSTRA, source, target, previous, visited);
            }
            for (Graph.Edge edge : graph.neighbors(current.node())) {
                long candidate = current.distance() + edge.weight();
                if (candidate < distances.getOrDefault(edge.to(), Long.MAX_VALUE)) {
                    distances.put(edge.to(), candidate);
                    previous.put(edge.to(), new Previous(current.node(), edge.weight()));
                    queue.add(new Candidate(edge.to(), candidate));
                }
            }
        }
        return unreachable(Algorithm.DIJKSTRA, visited);
    }

    private PathResult breadthFirst(Graph graph, String source, String target) {
        Queue<String> queue = new ArrayDeque<>();
        Set<String> discovered = new HashSet<>();
        Map<String, Previous> previous = new HashMap<>();
        List<String> visited = new ArrayList<>();

        queue.add(source);
        discovered.add(source);
        while (!queue.isEmpty()) {
            String current = queue.remove();
            visited.add(current);
            if (current.equals(target)) {
                return buildResult(Algorithm.BFS, source, target, previous, visited);
            }
            for (Graph.Edge edge : graph.neighbors(current)) {
                if (discovered.add(edge.to())) {
                    previous.put(edge.to(), new Previous(current, edge.weight()));
                    queue.add(edge.to());
                }
            }
        }
        return unreachable(Algorithm.BFS, visited);
    }

    private PathResult buildResult(Algorithm algorithm, String source, String target,
                                   Map<String, Previous> previous, List<String> visited) {
        Deque<String> path = new ArrayDeque<>();
        long cost = 0;
        String node = target;
        path.addFirst(node);
        while (!node.equals(source)) {
            Previous parent = previous.get(node);
            cost += parent.weight();
            node = parent.node();
            path.addFirst(node);
        }
        return new PathResult(algorithm, true, List.copyOf(path), cost,
                path.size() - 1, visited, visited.size());
    }

    private PathResult unreachable(Algorithm algorithm, List<String> visited) {
        return new PathResult(algorithm, false, List.of(), null, null, visited, visited.size());
    }
}
