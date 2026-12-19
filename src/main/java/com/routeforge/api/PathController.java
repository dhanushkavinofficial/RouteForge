package com.routeforge.api;

import com.routeforge.core.ComparisonResult;
import com.routeforge.core.Graph;
import com.routeforge.core.PathResult;
import com.routeforge.core.PathfindingService;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.MediaType;

@RestController
@RequestMapping(path = "/api/v1/paths", produces = MediaType.APPLICATION_JSON_VALUE)
public class PathController {
    private final PathfindingService service;

    public PathController(PathfindingService service) {
        this.service = service;
    }

    @PostMapping(path = "/solve", consumes = MediaType.APPLICATION_JSON_VALUE)
    public PathResult solve(@RequestBody SolveRequest request) {
        return service.solve(Graph.from(request.graph()), request.source(), request.target(),
                request.algorithm());
    }

    @PostMapping(path = "/compare", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ComparisonResult compare(@RequestBody CompareRequest request) {
        return service.compare(Graph.from(request.graph()), request.source(), request.target());
    }
}
