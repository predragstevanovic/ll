package com.labellens.api;

import com.labellens.llm.LlmException;
import com.labellens.runtime.GuardrailException;
import com.labellens.runtime.ScanNotFoundException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@RestControllerAdvice
public class ApiExceptionHandler {

    @ExceptionHandler(GuardrailException.class)
    ResponseEntity<ApiError> guardrail(GuardrailException e) {
        return ResponseEntity.status(e.status()).body(new ApiError(e.code(), e.getMessage()));
    }

    @ExceptionHandler(ScanNotFoundException.class)
    ResponseEntity<ApiError> notFound(ScanNotFoundException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(new ApiError("SCAN_NOT_FOUND", e.getMessage()));
    }

    @ExceptionHandler(LlmException.class)
    ResponseEntity<ApiError> llm(LlmException e) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(new ApiError("AI_UNAVAILABLE", e.getMessage()));
    }

    @ExceptionHandler(com.anthropic.errors.AnthropicServiceException.class)
    ResponseEntity<ApiError> provider(com.anthropic.errors.AnthropicServiceException e) {
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(new ApiError("AI_PROVIDER_ERROR", "AI provider returned HTTP " + e.statusCode()));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<ApiError> tooLarge(MaxUploadSizeExceededException e) {
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(new ApiError("IMAGE_TOO_LARGE", "Image exceeds the upload limit"));
    }
}
