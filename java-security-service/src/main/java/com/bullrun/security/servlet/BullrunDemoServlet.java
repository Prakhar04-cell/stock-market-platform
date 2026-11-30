package com.bullrun.security.servlet;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.PrintWriter;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * Direct {@link HttpServlet} implementation demonstrating Jakarta Servlet container integration,
 * explicit UTF-8 response streaming, input bounding, and server-side {@link HttpSession} state.
 */
public class BullrunDemoServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    private static final int MAX_PARAM_LENGTH = 500;
    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws ServletException, IOException {
        req.setCharacterEncoding("UTF-8");
        resp.setCharacterEncoding("UTF-8");
        resp.setContentType("application/json;charset=UTF-8");
        resp.setStatus(HttpServletResponse.SC_OK);

        String pathInfo = req.getPathInfo();
        String echoParam = sanitizeInput(req.getParameter("echo"));

        Map<String, Object> payload = new HashMap<>();
        payload.put("status", "UP");
        payload.put("service", "BullRun Dedicated Jakarta HttpServlet Demo");
        payload.put("servletClass", this.getClass().getName());
        payload.put("servletContextName", req.getServletContext() != null ? req.getServletContext().getServletContextName() : "BullRun");
        payload.put("protocol", req.getProtocol());
        payload.put("requestUri", req.getRequestURI());
        payload.put("pathInfo", pathInfo != null ? pathInfo : "/");
        payload.put("timestamp", Instant.now().toString());

        attachSessionMetadata(req.getSession(true), payload);

        if (echoParam != null && !echoParam.isEmpty()) {
            payload.put("echo", echoParam);
        }

        payload.put("capabilities", Map.of(
            "directServletApi", true,
            "embeddedTomcatContainer", true,
            "httpSessionTracking", true,
            "safeJsonSerialization", true
        ));

        PrintWriter writer = resp.getWriter();
        writer.write(OBJECT_MAPPER.writeValueAsString(payload));
        writer.flush();
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws ServletException, IOException {
        req.setCharacterEncoding("UTF-8");
        resp.setCharacterEncoding("UTF-8");
        resp.setContentType("application/json;charset=UTF-8");

        String message = sanitizeInput(req.getParameter("message"));
        if ((message == null || message.isEmpty()) && req.getReader() != null) {
            message = extractMessageFromBody(req.getReader());
        }

        if (message == null || message.isEmpty()) {
            message = "POST payload acknowledged by BullrunDemoServlet";
        }

        resp.setStatus(HttpServletResponse.SC_CREATED);

        Map<String, Object> payload = new HashMap<>();
        payload.put("status", "CREATED");
        payload.put("message", message);
        payload.put("servletClass", this.getClass().getName());
        payload.put("timestamp", Instant.now().toString());
        attachSessionMetadata(req.getSession(true), payload);

        PrintWriter writer = resp.getWriter();
        writer.write(OBJECT_MAPPER.writeValueAsString(payload));
        writer.flush();
    }

    private void attachSessionMetadata(HttpSession session, Map<String, Object> payload) {
        if (session == null) {
            return;
        }
        Integer visits = (Integer) session.getAttribute("visitCount");
        int nextCount = (visits != null ? visits : 0) + 1;
        session.setAttribute("visitCount", nextCount);
        session.setAttribute("lastAccessAt", Instant.now().toString());

        String id = session.getId();
        String maskedId = (id != null && id.length() > 6) ? id.substring(0, 6) + "..." : id;
        payload.put("session", Map.of(
            "sessionIdPrefix", maskedId != null ? maskedId : "unknown",
            "newSession", session.isNew(),
            "visitCount", nextCount
        ));
    }

    private String extractMessageFromBody(BufferedReader reader) throws IOException {
        StringBuilder raw = new StringBuilder();
        try (BufferedReader br = reader) {
            String line;
            while ((line = br.readLine()) != null && raw.length() < MAX_PARAM_LENGTH * 2) {
                raw.append(line);
            }
        }
        String body = raw.toString().trim();
        if (body.isEmpty()) {
            return null;
        }
        if (body.startsWith("{")) {
            try {
                JsonNode node = OBJECT_MAPPER.readTree(body);
                if (node.hasNonNull("message")) {
                    return sanitizeInput(node.get("message").asText());
                }
            } catch (IOException ignored) {
                // Fall back to sanitized text snippet when non-JSON body is sent
            }
        }
        return sanitizeInput(body);
    }

    private String sanitizeInput(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        return trimmed.length() <= MAX_PARAM_LENGTH
            ? trimmed
            : trimmed.substring(0, MAX_PARAM_LENGTH);
    }
}
