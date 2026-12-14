package com.njwealth.wealthgenix.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** CORS for the Flutter web build and local development. Native mobile apps do not need it. */
@Configuration
public class WebConfig implements WebMvcConfigurer {
    @Value("${wealthgenix.cors-origins:*}")
    private String[] origins;

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**").allowedOriginPatterns(origins).allowedMethods("GET", "POST", "DELETE", "OPTIONS").allowedHeaders("*");
    }
}
