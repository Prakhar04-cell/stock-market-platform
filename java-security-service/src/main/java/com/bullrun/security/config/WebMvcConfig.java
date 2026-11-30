package com.bullrun.security.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.lang.NonNull;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Objects;

/**
 * Web MVC configuration reading permitted CORS origins from environment configuration.
 */
@Configuration
public class WebMvcConfig implements WebMvcConfigurer {

    @NonNull
    private final String[] allowedOrigins;

    public WebMvcConfig(
        @Value("${bullrun.cors.allowed-origins:http://localhost:3000,http://127.0.0.1:3000,http://localhost:8000}")
        @NonNull String[] allowedOrigins
    ) {
        this.allowedOrigins = Objects.requireNonNull(allowedOrigins, "allowedOrigins must not be null");
    }

    @Override
    public void addCorsMappings(@NonNull CorsRegistry registry) {
        registry.addMapping("/**")
            .allowedOrigins(allowedOrigins)
            .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
            .allowedHeaders("*")
            .exposedHeaders("X-Request-Id", "X-Audit-Integrity-SHA256", "X-Portfolio-Integrity-SHA256")
            .allowCredentials(true)
            .maxAge(3600);
    }
}
