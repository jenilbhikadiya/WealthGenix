package com.njwealth.wealthgenix;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/** NJ WealthGenix API for the mobile app. */
@SpringBootApplication
@EnableScheduling
public class WealthGenixApplication {
    public static void main(String[] args) {
        SpringApplication.run(WealthGenixApplication.class, args);
    }
}
