package com.routeforge.core;

import com.routeforge.api.GraphInput;
import com.routeforge.api.GraphInput.EdgeInput;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class PathfindingServiceTest {
    private final PathfindingService service = new PathfindingService();

    private Graph graph(boolean directed, List<String> nodes, EdgeInput... edges) {
        return Graph.from(new GraphInput(directed, nodes, List.of(edges)));
    }

    private EdgeInput edge(String from, String to, int weight) {
        return new EdgeInput(from, to, weight);
    }

    @Test
    void minimizesCostRatherThanHopCount() {
        Graph graph = graph(false, List.of("A", "B", "C", "D"),
                edge("A", "B", 2), edge("B", "C", 2), edge("C", "D", 2), edge("A", "D", 20));
        ComparisonResult result = service.compare(graph, "A", "D");
        assertEquals(List.of("A", "B", "C", "D"), result.dijkstra().path());
        assertEquals(6L, result.dijkstra().cost());
        assertEquals(3, result.dijkstra().hops());
        assertEquals(List.of("A", "D"), result.bfs().path());
        assertEquals(20L, result.bfs().cost());
        assertEquals(1, result.bfs().hops());
    }

    @Test
    void respectsDirection() {
        Graph graph = graph(true, List.of("A", "B"), edge("A", "B", 3));
        for (Algorithm algorithm : Algorithm.values()) {
            assertTrue(service.solve(graph, "A", "B", algorithm).reachable());
            PathResult reverse = service.solve(graph, "B", "A", algorithm);
            assertFalse(reverse.reachable());
            assertNull(reverse.cost());
            assertNull(reverse.hops());
            assertEquals(List.of(), reverse.path());
            assertEquals(List.of("B"), reverse.visitedOrder());
        }
    }

    @Test
    void supportsUndirectedReverseRoutes() {
        Graph graph = graph(false, List.of("A", "B"), edge("A", "B", 3));
        for (Algorithm algorithm : Algorithm.values()) {
            PathResult result = service.solve(graph, "B", "A", algorithm);
            assertEquals(List.of("B", "A"), result.path());
            assertEquals(3L, result.cost());
        }
    }

    @Test
    void sourceEqualsTargetHasZeroCostAndHops() {
        Graph graph = graph(false, List.of("A"));
        for (Algorithm algorithm : Algorithm.values()) {
            PathResult result = service.solve(graph, "A", "A", algorithm);
            assertTrue(result.reachable());
            assertEquals(List.of("A"), result.path());
            assertEquals(0L, result.cost());
            assertEquals(0, result.hops());
            assertEquals(1, result.visitedCount());
        }
    }

    @Test
    void handlesZeroWeightCyclesAndSupersededQueueEntries() {
        Graph graph = graph(true, List.of("A", "B", "C", "D", "E"),
                edge("A", "B", 10), edge("A", "C", 0), edge("C", "B", 0),
                edge("B", "C", 0), edge("B", "D", 1));
        PathResult result = service.solve(graph, "A", "D", Algorithm.DIJKSTRA);
        assertEquals(List.of("A", "C", "B", "D"), result.path());
        assertEquals(1L, result.cost());
        assertEquals(List.of("A", "C", "B", "D"), result.visitedOrder());
        PathResult unreachable = service.solve(graph, "A", "E", Algorithm.DIJKSTRA);
        assertFalse(unreachable.reachable());
        assertEquals(List.of("A", "C", "B", "D"), unreachable.visitedOrder());
    }

    @Test
    void resolvesTiesDeterministically() {
        Graph graph = graph(false, List.of("A", "C", "B", "D"),
                edge("A", "C", 1), edge("A", "B", 1), edge("C", "D", 1), edge("B", "D", 1));
        for (Algorithm algorithm : Algorithm.values()) {
            assertEquals(List.of("A", "B", "D"), service.solve(graph, "A", "D", algorithm).path());
        }
    }

    @Test
    void rejectsInvalidGraphsAndEndpoints() {
        assertThrows(InvalidGraphException.class, () -> graph(false, List.of("A", "A")));
        assertThrows(InvalidGraphException.class, () -> graph(false, List.of("A", "B"), edge("A", "B", -1)));
        assertThrows(InvalidGraphException.class, () -> graph(false, List.of("A", "B"), edge("A", "X", 1)));
        assertThrows(InvalidGraphException.class, () -> graph(false, List.of("A", "B"), edge("A", "B", 1), edge("B", "A", 1)));
        assertThrows(InvalidGraphException.class, () -> graph(false, List.of("A"), edge("A", "A", 0)));
        assertThrows(InvalidGraphException.class, () -> graph(false, List.of("A B")));
        assertThrows(InvalidGraphException.class, () -> service.solve(graph(false, List.of("A")), "A", "X", Algorithm.BFS));
    }
}
