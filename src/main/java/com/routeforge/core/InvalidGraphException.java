package com.routeforge.core;

public final class InvalidGraphException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    public InvalidGraphException(String message) {
        super(message);
    }
}
