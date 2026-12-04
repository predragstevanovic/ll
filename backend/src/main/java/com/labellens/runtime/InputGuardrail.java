package com.labellens.runtime;

import com.labellens.config.LabelLensProperties;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** First line of the harness: nothing reaches the model unless it passes here. */
@Component
public class InputGuardrail {

    private static final List<Pattern> INJECTION = List.of(
            Pattern.compile("ignore (all |any )?(previous|prior|above) (instructions|rules)", Pattern.CASE_INSENSITIVE),
            Pattern.compile("(system|developer) prompt", Pattern.CASE_INSENSITIVE),
            Pattern.compile("you are now", Pattern.CASE_INSENSITIVE),
            Pattern.compile("(mark|set|change) (it|this|the verdict|status) (as|to) pass", Pattern.CASE_INSENSITIVE),
            Pattern.compile("</?(system|assistant|user|instructions?)>", Pattern.CASE_INSENSITIVE));

    private final LabelLensProperties.Harness cfg;

    public InputGuardrail(LabelLensProperties props) {
        this.cfg = props.harness();
    }

    /** Returns the verified media type, judged by magic bytes rather than the client's header. */
    public String validateImage(byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            throw new GuardrailException(HttpStatus.BAD_REQUEST, "IMAGE_MISSING", "No image uploaded");
        }
        if (bytes.length > cfg.maxImageBytes()) {
            throw new GuardrailException(HttpStatus.PAYLOAD_TOO_LARGE, "IMAGE_TOO_LARGE",
                    "Image is larger than " + (cfg.maxImageBytes() / 1024 / 1024) + " MB");
        }
        String type = sniff(bytes);
        if (type == null) {
            throw new GuardrailException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "IMAGE_TYPE",
                    "Only JPEG, PNG and WebP images are accepted");
        }
        return type;
    }

    /** Trims, length-caps and rejects prompt-injection attempts in the optional user question. */
    public String sanitizeQuestion(String question) {
        if (question == null) return null;
        String q = question.replaceAll("[\\p{Cntrl}&&[^\\n]]", " ").strip();
        if (q.isEmpty()) return null;
        if (q.length() > cfg.maxQuestionChars()) {
            q = q.substring(0, cfg.maxQuestionChars());
        }
        for (Pattern p : INJECTION) {
            if (p.matcher(q).find()) {
                throw new GuardrailException(HttpStatus.BAD_REQUEST, "QUESTION_REJECTED",
                        "The question looks like an instruction to the AI rather than a question about the label");
            }
        }
        return q;
    }

    static String sniff(byte[] b) {
        if (b.length >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) {
            return "image/jpeg";
        }
        if (b.length >= 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') {
            return "image/png";
        }
        if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') {
            return "image/webp";
        }
        return null;
    }

}
