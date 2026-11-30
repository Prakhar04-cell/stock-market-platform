package com.bullrun.security.servlet;

import jakarta.servlet.ServletContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;

import java.io.BufferedReader;
import java.io.PrintWriter;
import java.io.StringReader;
import java.io.StringWriter;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@DisplayName("PART H: Servlets, Session Tracking & Web Container Integration")
class BullrunDemoServletTest {

    @Autowired
    private TestRestTemplate restTemplate;

    @Test
    @DisplayName("Direct HttpServlet: doGet outputs valid JSON, increments HttpSession visitCount, and bounds echo")
    void testBullrunDemoServletDirectUnit() throws Exception {
        BullrunDemoServlet servlet = new BullrunDemoServlet();

        HttpServletRequest request = mock(HttpServletRequest.class);
        HttpServletResponse response = mock(HttpServletResponse.class);
        ServletContext servletContext = mock(ServletContext.class);
        HttpSession session = mock(HttpSession.class);

        when(request.getServletContext()).thenReturn(servletContext);
        when(servletContext.getServletContextName()).thenReturn("BullRun-Tomcat");
        when(request.getProtocol()).thenReturn("HTTP/1.1");
        when(request.getRequestURI()).thenReturn("/demo/servlet/health");
        when(request.getPathInfo()).thenReturn("/health");
        when(request.getParameter("echo")).thenReturn("  review-2-evaluator  ");
        when(request.getSession(true)).thenReturn(session);
        when(session.getId()).thenReturn("SESSION1234567890");
        when(session.getAttribute("visitCount")).thenReturn(2);
        when(session.isNew()).thenReturn(false);

        StringWriter responseBody = new StringWriter();
        PrintWriter printWriter = new PrintWriter(responseBody);
        when(response.getWriter()).thenReturn(printWriter);

        servlet.doGet(request, response);

        verify(response).setStatus(HttpServletResponse.SC_OK);
        verify(response).setContentType("application/json;charset=UTF-8");
        verify(session).setAttribute("visitCount", 3);

        String jsonOutput = responseBody.toString();
        assertNotNull(jsonOutput);
        assertTrue(jsonOutput.contains("\"status\":\"UP\""));
        assertTrue(jsonOutput.contains("\"echo\":\"review-2-evaluator\""));
        assertTrue(jsonOutput.contains("\"visitCount\":3"));
        assertTrue(jsonOutput.contains("\"sessionIdPrefix\":\"SESSIO...\""));
    }

    @Test
    @DisplayName("Direct HttpServlet: doPost supports form parameter and JSON body input")
    void testBullrunDemoServletPost() throws Exception {
        BullrunDemoServlet servlet = new BullrunDemoServlet();

        HttpServletRequest request = mock(HttpServletRequest.class);
        HttpServletResponse response = mock(HttpServletResponse.class);

        when(request.getParameter("message")).thenReturn(null);
        when(request.getReader()).thenReturn(new BufferedReader(new StringReader("{\"message\":\"JSON post event\"}")));

        StringWriter responseBody = new StringWriter();
        PrintWriter printWriter = new PrintWriter(responseBody);
        when(response.getWriter()).thenReturn(printWriter);

        servlet.doPost(request, response);

        verify(response).setStatus(HttpServletResponse.SC_CREATED);
        verify(response).setContentType("application/json;charset=UTF-8");

        String jsonOutput = responseBody.toString();
        assertTrue(jsonOutput.contains("\"status\":\"CREATED\""));
        assertTrue(jsonOutput.contains("\"message\":\"JSON post event\""));
    }

    @Test
    @DisplayName("Servlet Registration: Embedded Tomcat routes servlet paths with X-Request-Id correlation")
    void testServletEndpointViaHttp() {
        ResponseEntity<String> response = restTemplate.getForEntity("/demo/servlet/health", String.class);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getHeaders().getFirst("X-Request-Id"));
        String body = response.getBody();
        assertNotNull(body);
        assertTrue(body.contains("\"status\":\"UP\""));
        assertTrue(body.contains("\"httpSessionTracking\":true"));

        ResponseEntity<String> proxyResponse = restTemplate.getForEntity("/api/java/demo/servlet/health", String.class);
        assertEquals(HttpStatus.OK, proxyResponse.getStatusCode());
        String proxyBody = proxyResponse.getBody();
        assertNotNull(proxyBody);
        assertTrue(proxyBody.contains("\"status\":\"UP\""));
    }
}
