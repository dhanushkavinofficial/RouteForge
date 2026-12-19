package com.routeforge.api;

import java.util.List;

public record GraphInput(Boolean directed, List<String> nodes, List<EdgeInput> edges) {
    public record EdgeInput(String from, String to, Integer weight) {}
}
