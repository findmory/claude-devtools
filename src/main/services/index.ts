/**
 * Services barrel export - Re-exports all services for backward compatibility.
 *
 * Domain organization:
 * - agent/: Driving Claude Code sessions via the Agent SDK
 * - analysis/: Chunk building and session analysis
 * - discovery/: Scanning and locating session data
 * - error/: Error detection and notification triggers
 * - infrastructure/: Core application infrastructure
 * - parsing/: Parsing JSONL and configuration files
 * - terminal/: Interactive shells for the right-hand panel
 */

export * from './agent';
export * from './analysis';
export * from './discovery';
export * from './error';
export * from './infrastructure';
export * from './parsing';
export * from './terminal';
