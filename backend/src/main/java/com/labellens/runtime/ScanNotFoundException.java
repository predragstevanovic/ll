package com.labellens.runtime;

public class ScanNotFoundException extends RuntimeException {
    public ScanNotFoundException(String scanId) {
        super("No pending scan " + scanId + " (it may have expired after 30 minutes)");
    }
}
