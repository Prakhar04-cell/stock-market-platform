package com.bullrun.security;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.scheduling.annotation.EnableAsync;

/**
 * Entry point for the BullRun Java Security &amp; Analytics Microservice.
 * Configured as a stateless JWT resource server without default in-memory user credentials.
 */
@SpringBootApplication(exclude = { UserDetailsServiceAutoConfiguration.class })
@EnableAsync
@ConfigurationPropertiesScan
public class BullrunSecurityApplication {

    public static void main(String[] args) {
        SpringApplication.run(BullrunSecurityApplication.class, args);
    }
}
