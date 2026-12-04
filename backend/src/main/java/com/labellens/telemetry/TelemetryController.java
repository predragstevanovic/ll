package com.labellens.telemetry;

import com.labellens.config.LabelLensProperties;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/telemetry")
public class TelemetryController {

    private final TelemetryCounters counters;
    private final LabelLensProperties props;

    public TelemetryController(TelemetryCounters counters, LabelLensProperties props) {
        this.counters = counters;
        this.props = props;
    }

    @GetMapping("/summary")
    public Map<String, Object> summary() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("redis", counters.redisUp() ? "UP" : "DOWN");
        out.put("models", Map.of(
                "extraction", props.ai().extractionModel(),
                "fast", props.ai().fastModel(),
                "reasoning", props.ai().reasoningModel()));
        out.put("promptVersion", props.ai().promptVersion());
        // Lets the web app decide between the AI label reader and on-device OCR.
        String key = props.ai().apiKey();
        out.put("ai", key != null && !key.isBlank() ? "ENABLED" : "DISABLED");
        out.put("counters", counters.snapshot());
        return out;
    }
}
