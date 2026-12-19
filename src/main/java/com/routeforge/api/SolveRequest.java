package com.routeforge.api;

import com.routeforge.core.Algorithm;

public record SolveRequest(GraphInput graph, String source, String target, Algorithm algorithm) {}
