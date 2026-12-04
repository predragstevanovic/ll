package com.labellens.config;

import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.labellens.cache.CacheStore;
import com.labellens.cache.RedisCacheStore;
import com.labellens.llm.AnthropicLlmGateway;
import com.labellens.llm.DisabledLlmGateway;
import com.labellens.llm.LlmGateway;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.core.StringRedisTemplate;

@Configuration
public class InfrastructureConfig {

    private static final Logger log = LoggerFactory.getLogger(InfrastructureConfig.class);

    @Bean
    CacheStore cacheStore(StringRedisTemplate redis) {
        return new RedisCacheStore(redis);
    }

    @Bean
    LlmGateway llmGateway(LabelLensProperties props) {
        String key = props.ai().apiKey();
        if (key == null || key.isBlank()) {
            log.warn("ANTHROPIC_API_KEY not set — scans will return 503 until it is configured");
            return new DisabledLlmGateway();
        }
        var client = AnthropicOkHttpClient.builder()
                .apiKey(key)
                .timeout(Duration.ofSeconds(60))
                .maxRetries(2)
                .build();
        return new AnthropicLlmGateway(client, props.ai());
    }
}
