package com.routeforge.core;

import java.util.List;

public record PathResult(Algorithm algorithm, boolean reachable, List<String> path,
                         Long cost, Integer hops, List<String> visitedOrder, int visitedCount) {
    public PathResult {
        path = List.copyOf(path);
        visitedOrder = List.copyOf(visitedOrder);
    }
}
