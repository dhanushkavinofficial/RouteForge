"use strict";

const $ = id => document.getElementById(id);
const canvas = $("graphCanvas");
const ctx = canvas.getContext("2d");
const MAX_NODES = 200, MAX_EDGES = 2000, MAX_WEIGHT = 1000000;
const palette = { neutral: "#253b4f", outline: "#6b8497", edge: "#455a6e",
    visited: "#938eec", route: "#6ce5b1", source: "#65b3ff", target: "#f9c779" };

const state = {
    nodes: [], edges: [], directed: false, source: "", target: "", mode: "select",
    pendingFrom: null, selected: null, drag: null,
    result: null, comparison: null, visited: new Set(), revealPath: false,
    animation: 0, requestId: 0, abort: null,
    size: { width: 0, height: 0, radius: 20 }
};

function report(message, type = "") {
    $("status").textContent = message;
    $("status").className = "status" + (type ? " " + type : "");
}

function serverStatus(message, failed = false) {
    const element = $("serverState");
    element.replaceChildren(document.createElement("span"), document.createTextNode(message));
    element.classList.toggle("error", failed);
}

function sampleGraph() {
    invalidate();
    state.nodes = [
        { id: "A", x: .12, y: .48 }, { id: "B", x: .32, y: .20 },
        { id: "C", x: .55, y: .26 }, { id: "D", x: .34, y: .77 },
        { id: "E", x: .66, y: .75 }, { id: "F", x: .86, y: .48 }
    ];
    state.edges = [
        { from: "A", to: "B", weight: 2 }, { from: "B", to: "C", weight: 2 },
        { from: "C", to: "F", weight: 2 }, { from: "A", to: "D", weight: 5 },
        { from: "D", to: "E", weight: 4 }, { from: "E", to: "F", weight: 3 },
        { from: "B", to: "D", weight: 3 }, { from: "C", to: "E", weight: 3 },
        { from: "A", to: "F", weight: 15 }
    ];
    state.directed = false; state.source = "A"; state.target = "F";
    state.selected = null; state.pendingFrom = null;
    setMode("select");
    refreshEditor();
    report("Sample loaded: compare A → F to see the difference.");
}

function invalidate() {
    state.requestId++;
    state.abort?.abort();
    state.abort = null;
    state.animation++;
    state.result = null;
    state.comparison = null;
    state.visited.clear();
    state.revealPath = false;
    $("metrics").hidden = true;
    $("result").hidden = true;
    $("showOther").hidden = true;
    renderComparison();
    updateButtons(false);
    serverStatus("Ready to solve");
    draw();
}

function graphChanged(message) {
    invalidate();
    refreshEditor();
    report(message);
}

function refreshOptions(element, desired) {
    const old = desired ?? element.value;
    element.replaceChildren();
    if (!state.nodes.length) {
        const option = document.createElement("option");
        option.value = ""; option.textContent = "No nodes";
        element.append(option);
    }
    for (const node of state.nodes) {
        const option = document.createElement("option");
        option.value = node.id; option.textContent = node.id;
        element.append(option);
    }
    if (state.nodes.some(node => node.id === old)) element.value = old;
    return element.value;
}

function refreshEditor() {
    state.source = refreshOptions($("source"), state.source);
    state.target = refreshOptions($("target"), state.target);
    const from = refreshOptions($("edgeFrom"));
    const to = refreshOptions($("edgeTo"));
    if (from === to && state.nodes.length > 1) {
        $("edgeTo").value = state.nodes.find(node => node.id !== from).id;
    }
    $("directed").checked = state.directed;
    $("graphStats").textContent = state.nodes.length + " nodes · " + state.edges.length + " edges · " + (state.directed ? "directed" : "undirected");
    renderItems();
    updateButtons(Boolean(state.abort));
    draw();
}

function itemRow(labelText, buttonText, onClick) {
    const row = document.createElement("div"); row.className = "item";
    const label = document.createElement("span"); label.textContent = labelText;
    const button = document.createElement("button"); button.type = "button"; button.textContent = "×";
    button.setAttribute("aria-label", buttonText); button.addEventListener("click", onClick);
    row.append(label, button);
    return row;
}

function emptyText(label) {
    const element = document.createElement("p");
    element.className = "empty"; element.textContent = label;
    return element;
}

function renderItems() {
    const nodes = $("nodeList"), edges = $("edgeList");
    nodes.replaceChildren();
    edges.replaceChildren();
    for (const node of state.nodes) {
        nodes.append(itemRow(node.id, "Remove node " + node.id, () => removeNode(node.id)));
    }
    state.edges.forEach((edge, index) => {
        const name = edge.from + (state.directed ? " → " : " ↔ ") + edge.to;
        edges.append(itemRow(name + " · " + edge.weight, "Remove edge " + name, () => {
            state.edges.splice(index, 1);
            graphChanged("Connection removed.");
        }));
    });
    if (!state.nodes.length) nodes.append(emptyText("No nodes yet."));
    if (!state.edges.length) edges.append(emptyText("No connections yet."));
}

function nextNodeId() {
    for (let number = 0; number <= MAX_NODES; number++) {
        const candidate = number < 26 ? String.fromCharCode(65 + number) : "N" + (number + 1);
        if (!state.nodes.some(node => node.id === candidate)) return candidate;
    }
    return "";
}

function addNode(id, x, y) {
    if (state.nodes.length >= MAX_NODES) return report("The graph already has 200 nodes.", "error");
    const name = id || nextNodeId();
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(name)) return report("Use 1–24 letters, digits, underscores or hyphens.", "error");
    if (state.nodes.some(node => node.id === name)) return report("That node ID already exists.", "error");
    const index = state.nodes.length;
    // Space form-created nodes on a growing grid; users may move them later.
    const columns = 10;
    state.nodes.push({ id: name, x: x ?? (.12 + (index % columns) * .084), y: y ?? (.13 + (Math.floor(index / columns) % 7) * .12) });
    if (!state.source) state.source = name;
    state.target = name;
    graphChanged("Added node " + name + ".");
    return true;
}

function removeNode(id) {
    state.nodes = state.nodes.filter(node => node.id !== id);
    state.edges = state.edges.filter(edge => edge.from !== id && edge.to !== id);
    if (state.pendingFrom === id) state.pendingFrom = null;
    if (state.selected === id) state.selected = null;
    if (state.drag?.id === id) state.drag = null;
    graphChanged("Removed node " + id + " and its connections.");
}

function edgeExists(from, to, directed = state.directed) {
    return state.edges.some(edge => edge.from === from && edge.to === to ||
        (!directed && edge.from === to && edge.to === from));
}

function addEdge(from, to, value) {
    if (!state.nodes.some(node => node.id === from) || !state.nodes.some(node => node.id === to))
        return report("Select two existing nodes.", "error");
    if (from === to) return report("A connection must join two different nodes.", "error");
    if (state.edges.length >= MAX_EDGES) return report("The graph already has 2,000 edges.", "error");
    if (edgeExists(from, to)) return report("That connection already exists.", "error");
    const weight = Number(value);
    if (String(value).trim() === "" || !Number.isInteger(weight) || weight < 0 || weight > MAX_WEIGHT)
        return report("Weight must be an integer from 0 to 1,000,000.", "error");
    state.edges.push({ from, to, weight });
    graphChanged("Connection added.");
    return true;
}

function updateButtons(busy) {
    const unavailable = !state.nodes.length || busy;
    $("solve").disabled = unavailable; $("compare").disabled = unavailable;
    $("replay").disabled = busy; $("showOther").disabled = busy;
    $("solve").textContent = busy ? "Running…" : "Find path";
}

function setMode(mode) {
    state.mode = mode; state.pendingFrom = null; state.drag = null;
    for (const button of document.querySelectorAll("[data-mode]")) {
        button.classList.toggle("active", button.dataset.mode === mode);
        button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    }
    canvas.style.cursor = mode === "select" ? "grab" : "crosshair";
    $("canvasHelp").textContent = ({
        select: "Drag a node to reposition it.",
        node: "Click empty space to add a node.",
        edge: "Click a start node, then an end node to connect them."
    })[mode];
    draw();
}

function position(node) {
    const { width, height, radius } = state.size;
    return { x: radius + 4 + node.x * Math.max(0, width - 2 * (radius + 4)),
        y: radius + 4 + node.y * Math.max(0, height - 2 * (radius + 4)) };
}

function normalized(point) {
    const { width, height, radius } = state.size;
    const clamp = value => Math.min(1, Math.max(0, value));
    return {
        x: clamp((point.x - radius - 4) / Math.max(1, width - 2 * (radius + 4))),
        y: clamp((point.y - radius - 4) / Math.max(1, height - 2 * (radius + 4)))
    };
}

function draw() {
    if (!ctx || !state.size.width) return;
    const { width, height, radius } = state.size;
    ctx.clearRect(0, 0, width, height);
    const byId = new Map(state.nodes.map(node => [node.id, node]));
    const routePairs = new Set();
    if (state.revealPath && state.result?.reachable) {
        const path = state.result.path;
        for (let i = 1; i < path.length; i++) {
            routePairs.add(path[i - 1] + "|" + path[i]);
            if (!state.directed) routePairs.add(path[i] + "|" + path[i - 1]);
        }
    }
    const pairs = new Set(state.edges.map(edge => edge.from + "|" + edge.to));
    const labels = [];
    for (const edge of state.edges) {
        const start = position(byId.get(edge.from)), end = position(byId.get(edge.to));
        const dx = end.x - start.x, dy = end.y - start.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 1) continue;
        const ux = dx / distance, uy = dy / distance;
        const offset = state.directed && pairs.has(edge.to + "|" + edge.from) ? 9 : 0;
        const sx = start.x + ux * radius - uy * offset;
        const sy = start.y + uy * radius + ux * offset;
        const ex = end.x - ux * radius - uy * offset;
        const ey = end.y - uy * radius + ux * offset;
        const onPath = routePairs.has(edge.from + "|" + edge.to);
        ctx.strokeStyle = onPath ? palette.route : palette.edge;
        ctx.lineWidth = onPath ? 3.5 : 1.6;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
        if (state.directed) {
            ctx.fillStyle = ctx.strokeStyle;
            ctx.beginPath(); ctx.moveTo(ex, ey);
            ctx.lineTo(ex - ux * 10 - uy * 5, ey - uy * 10 + ux * 5);
            ctx.lineTo(ex - ux * 10 + uy * 5, ey - uy * 10 - ux * 5); ctx.closePath(); ctx.fill();
        }
        labels.push({ mx: (sx + ex) / 2, my: (sy + ey) / 2,
            weight: String(edge.weight), onPath });
    }
    // Draw labels above every connection, even when lines intersect.
    for (const { mx, my, weight, onPath } of labels) {
        ctx.font = "600 11px system-ui";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        const boxWidth = ctx.measureText(weight).width + 12;
        ctx.fillStyle = "#101c29"; ctx.fillRect(mx - boxWidth / 2, my - 9, boxWidth, 18);
        ctx.strokeStyle = onPath ? palette.route : palette.edge; ctx.lineWidth = 1;
        ctx.strokeRect(mx - boxWidth / 2, my - 9, boxWidth, 18);
        ctx.fillStyle = onPath ? palette.route : "#c1d5e5"; ctx.fillText(weight, mx, my);
    }
    const routeNodes = new Set(state.revealPath ? state.result?.path : []);
    for (const node of state.nodes) {
        const p = position(node);
        let color = palette.outline;
        if (state.visited.has(node.id)) color = palette.visited;
        if (routeNodes.has(node.id)) color = palette.route;
        if (node.id === state.source) color = palette.source;
        if (node.id === state.target && node.id !== state.source) color = palette.target;
        if (state.pendingFrom === node.id || state.selected === node.id) {
            ctx.beginPath(); ctx.arc(p.x, p.y, radius + 4, 0, Math.PI * 2);
            ctx.strokeStyle = "#f1f7fb"; ctx.lineWidth = 1.5; ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = "#0c1520"; ctx.stroke();
        ctx.fillStyle = "#091923"; ctx.font = "700 " + (radius <= 16 ? 10 : 12) + "px system-ui";
        const label = node.id.length > 5 ? node.id.slice(0, 4) + "…" : node.id;
        ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(label, p.x, p.y, radius * 1.75);
    }
}

function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    state.size = { width: rect.width, height: rect.height, radius: rect.width < 500 ? 16 : 20 };
    draw();
}

function pointFor(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function hitTest(point) {
    return [...state.nodes].reverse().find(node => {
        const p = position(node);
        return Math.hypot(point.x - p.x, point.y - p.y) <= state.size.radius + 4;
    });
}

canvas.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    const point = pointFor(event), node = hitTest(point);
    if (state.mode === "node" && !node) {
        const p = normalized(point); addNode("", p.x, p.y);
    } else if (state.mode === "edge" && node) {
        if (!state.pendingFrom) {
            state.pendingFrom = node.id;
            $("canvasHelp").textContent = "From " + node.id + ": choose the destination node.";
            draw();
        } else {
            if (addEdge(state.pendingFrom, node.id, $("canvasWeight").value)) setMode("edge");
        }
    } else if (state.mode === "select") {
        state.selected = node?.id ?? null;
        if (node) {
            const p = position(node);
            state.drag = { id: node.id, dx: point.x - p.x, dy: point.y - p.y };
            canvas.setPointerCapture(event.pointerId);
            canvas.style.cursor = "grabbing";
        }
        draw();
    }
});

canvas.addEventListener("pointermove", event => {
    if (!state.drag || !event.isPrimary) return;
    const node = state.nodes.find(node => node.id === state.drag.id);
    if (!node) return;
    const p = pointFor(event);
    Object.assign(node, normalized({ x: p.x - state.drag.dx, y: p.y - state.drag.dy }));
    draw();
});
function finishDrag() {
    state.drag = null; if (state.mode === "select") canvas.style.cursor = "grab";
}
canvas.addEventListener("pointerup", finishDrag);
canvas.addEventListener("pointercancel", finishDrag);
canvas.addEventListener("lostpointercapture", finishDrag);

function animate(result) {
    const token = ++state.animation;
    state.visited.clear(); state.revealPath = false; draw();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        state.visited = new Set(result.visitedOrder); state.revealPath = true; draw(); return;
    }
    let i = 0;
    let delay = Math.max(12, Math.min(115, 1700 / Math.max(1, result.visitedOrder.length)));
    function step() {
        if (token !== state.animation) return;
        if (i < result.visitedOrder.length) {
            state.visited.add(result.visitedOrder[i++]); draw(); setTimeout(step, delay);
        } else { state.revealPath = true; draw(); }
    }
    step();
}

function showResult(result) {
    state.result = result;
    $("metrics").hidden = false; $("result").hidden = false;
    $("cost").textContent = result.cost ?? "—";
    $("hops").textContent = result.hops ?? "—";
    $("visited").textContent = result.visitedCount;
    $("resultTitle").textContent = (result.algorithm === "BFS" ? "BFS" : "Dijkstra") + " route";
    $("pathText").textContent = result.reachable ? result.path.join(" → ") : "No available route";
    $("visitText").textContent = result.visitedOrder.join(" → ");
    $("showOther").hidden = !state.comparison;
    $("showOther").textContent = result.algorithm === "BFS" ? "Show Dijkstra" : "Show BFS";
    animate(result);
}

function renderComparison() {
    const container = $("comparisonContent");
    container.replaceChildren();
    if (!state.comparison) {
        const div = document.createElement("div"); div.className = "compare-empty";
        const icon = document.createElement("div"); icon.className = "compare-icon"; icon.textContent = "↔"; icon.setAttribute("aria-hidden", "true");
        const p = document.createElement("p"); p.textContent = "Run a comparison to see cost, hops, visited nodes and both paths.";
        div.append(icon, p); container.append(div); return;
    }
    for (const [title, result] of [["Dijkstra · minimum cost", state.comparison.dijkstra], ["BFS · minimum hops", state.comparison.bfs]]) {
        const article = document.createElement("article"); article.className = "compare-card";
        const h = document.createElement("h3"); h.textContent = title;
        const dl = document.createElement("dl");
        for (const [label, value] of [["Cost", result.cost], ["Hops", result.hops], ["Visited", result.visitedCount]]) {
            const div = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd");
            dt.textContent = label; dd.textContent = value ?? "—"; div.append(dt, dd); dl.append(div);
        }
        const path = document.createElement("p"); path.className = "compare-path";
        path.textContent = result.reachable ? result.path.join(" → ") : "No route";
        const button = document.createElement("button"); button.className = "button secondary small full";
        button.type = "button"; button.style.marginTop = "10px"; button.textContent = "Visualize route";
        button.addEventListener("click", () => showResult(result));
        article.append(h, dl, path, button); container.append(article);
    }
}

async function run(compare) {
    if (!state.nodes.length || !state.source || !state.target) return report("Add nodes and select endpoints first.", "error");
    invalidate();
    const id = state.requestId;
    const controller = new AbortController(); state.abort = controller;
    updateButtons(true); report("Searching graph…"); serverStatus("Searching");
    const body = {
        graph: { directed: state.directed, nodes: state.nodes.map(node => node.id), edges: state.edges },
        source: state.source, target: state.target
    };
    if (!compare) body.algorithm = $("algorithm").value;
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
        const response = await fetch("/api/v1/paths/" + (compare ? "compare" : "solve"), {
            method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify(body), signal: controller.signal
        });
        const json = await response.json();
        if (id !== state.requestId) return;
        if (!response.ok) throw new Error(json.message || "Request failed (HTTP " + response.status + ").");
        if (compare) {
            state.comparison = json; renderComparison(); showResult(json.dijkstra);
            report("Comparison complete. Toggle between routes.", "success");
        } else {
            showResult(json); report(json.reachable ? "Path found successfully." : "No route connects the selected endpoints.", json.reachable ? "success" : "");
        }
        serverStatus("API responded");
    } catch (error) {
        if (id !== state.requestId) return;
        report(error.name === "AbortError" ? "Request timed out. Try again." :
            (error instanceof TypeError ? "Cannot reach RouteForge. Make sure its Java server is running." : error.message), "error");
        serverStatus("Request failed", true);
    } finally {
        clearTimeout(timeout);
        if (id === state.requestId) { state.abort = null; updateButtons(false); }
    }
}

$("nodeForm").addEventListener("submit", event => {
    event.preventDefault(); if (addNode($("nodeName").value.trim())) $("nodeName").value = "";
});
$("edgeForm").addEventListener("submit", event => {
    event.preventDefault(); addEdge($("edgeFrom").value, $("edgeTo").value, $("edgeWeight").value);
});
$("source").addEventListener("change", event => { state.source = event.target.value; invalidate(); report("Source updated."); });
$("target").addEventListener("change", event => { state.target = event.target.value; invalidate(); report("Target updated."); });
$("algorithm").addEventListener("change", event => {
    invalidate();
    $("algorithmHint").textContent = event.target.value === "BFS" ?
        "Finds the fewest edges, regardless of weight." : "Finds the least total weight on non-negative edges.";
    report("Algorithm updated.");
});
$("directed").addEventListener("change", event => {
    if (!event.target.checked) {
        const seen = new Set();
        for (const edge of state.edges) {
            const key = [edge.from, edge.to].sort().join("|");
            if (seen.has(key)) {
                event.target.checked = true;
                return report("Remove opposite-direction duplicate edges before switching to undirected.", "error");
            }
            seen.add(key);
        }
    }
    state.directed = event.target.checked; graphChanged("Graph direction updated.");
});
for (const button of document.querySelectorAll("[data-mode]")) button.addEventListener("click", () => setMode(button.dataset.mode));
$("solve").addEventListener("click", () => run(false));
$("compare").addEventListener("click", () => run(true));
$("replay").addEventListener("click", () => { if (state.result) animate(state.result); });
$("showOther").addEventListener("click", () => {
    if (state.comparison) showResult(state.result.algorithm === "BFS" ? state.comparison.dijkstra : state.comparison.bfs);
});
$("clearGraph").addEventListener("click", () => {
    state.nodes = []; state.edges = []; state.source = ""; state.target = "";
    state.selected = null; state.pendingFrom = null; setMode("select");
    graphChanged("Graph cleared. Add nodes to start.");
});
$("resetDemo").addEventListener("click", sampleGraph);
new ResizeObserver(resize).observe(canvas);
sampleGraph();
resize();
