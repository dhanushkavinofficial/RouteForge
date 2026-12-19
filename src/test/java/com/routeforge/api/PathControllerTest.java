package com.routeforge.api;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class PathControllerTest {
    private static final String SOLVE = "/api/v1/paths/solve";
    private static final String COMPARE = "/api/v1/paths/compare";
    private static final String QUERY = """
            "graph": {
                "directed": false, "nodes": ["A","B","C"],
                "edges": [{"from":"A","to":"B","weight":2},
                          {"from":"B","to":"C","weight":2},
                          {"from":"A","to":"C","weight":9}]
            }, "source":"A", "target":"C"
            """;

    @Autowired MockMvc mvc;

    @Test
    void solveReturnsLeastCostPath() throws Exception {
        mvc.perform(post(SOLVE).contentType(MediaType.APPLICATION_JSON)
                        .content("{" + QUERY + ",\"algorithm\":\"DIJKSTRA\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.algorithm").value("DIJKSTRA"))
                .andExpect(jsonPath("$.cost").value(4))
                .andExpect(jsonPath("$.hops").value(2))
                .andExpect(jsonPath("$.path[1]").value("B"))
                .andExpect(jsonPath("$.visitedCount").value(3));
    }

    @Test
    void compareReturnsBothRoutes() throws Exception {
        mvc.perform(post(COMPARE).contentType(MediaType.APPLICATION_JSON).content("{" + QUERY + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dijkstra.cost").value(4))
                .andExpect(jsonPath("$.bfs.cost").value(9))
                .andExpect(jsonPath("$.bfs.hops").value(1));
    }

    @Test
    void missingAlgorithmIsBadRequest() throws Exception {
        mvc.perform(post(SOLVE).contentType(MediaType.APPLICATION_JSON).content("{" + QUERY + "}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    @Test
    void invalidWeightIsBadRequest() throws Exception {
        String invalid = QUERY.replace("\"weight\":2", "\"weight\":-1");
        mvc.perform(post(COMPARE).contentType(MediaType.APPLICATION_JSON).content("{" + invalid + "}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }

    @Test
    void malformedJsonReturnsStructuredError() throws Exception {
        mvc.perform(post(SOLVE).contentType(MediaType.APPLICATION_JSON).content("{"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_JSON"));
    }

    @Test
    void invalidAlgorithmReturnsStructuredError() throws Exception {
        mvc.perform(post(SOLVE).contentType(MediaType.APPLICATION_JSON)
                        .content("{" + QUERY + ",\"algorithm\":\"DFS\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_JSON"));
    }

    @Test
    void rejectsFractionalWeights() throws Exception {
        String invalid = QUERY.replace("\"weight\":2", "\"weight\":2.5");
        mvc.perform(post(COMPARE).contentType(MediaType.APPLICATION_JSON).content("{" + invalid + "}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_JSON"));
    }

    @Test
    void rejectsOversizedRequest() throws Exception {
        mvc.perform(post(COMPARE).contentType(MediaType.APPLICATION_JSON).content(" ".repeat(262145)))
                .andExpect(status().isPayloadTooLarge()).andExpect(jsonPath("$.code").value("PAYLOAD_TOO_LARGE"));
    }

    @Test
    void servesFrontend() throws Exception {
        mvc.perform(get("/")).andExpect(status().isOk()).andExpect(forwardedUrl("index.html"));
        mvc.perform(get("/index.html")).andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString("Graph workspace")));
        mvc.perform(get("/js/app.js")).andExpect(status().isOk());
        mvc.perform(get("/css/styles.css")).andExpect(status().isOk());
    }

    @Test
    void reportsUnreachableWithoutInventingCost() throws Exception {
        mvc.perform(post(COMPARE).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                        {"graph":{"directed":true,"nodes":["A","B"],"edges":[]},
                         "source":"A","target":"B"}
                        """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dijkstra.reachable").value(false))
                .andExpect(jsonPath("$.dijkstra.cost").isEmpty())
                .andExpect(jsonPath("$.bfs.path").isEmpty());
    }
}
