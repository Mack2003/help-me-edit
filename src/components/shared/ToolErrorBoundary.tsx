"use client";

import * as React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface ToolErrorBoundaryProps {
  children: React.ReactNode;
  toolName?: string;
}

interface ToolErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ToolErrorBoundary extends React.Component<
  ToolErrorBoundaryProps,
  ToolErrorBoundaryState
> {
  constructor(props: ToolErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ToolErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Unexpected rendering error inside tool workspace.",
    };
  }

  handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  render() {
    if (this.state.hasError) {
      return (
        <Alert variant="destructive" className="my-4 flex-col sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <p className="font-semibold">
                {this.props.toolName ?? "Tool workspace"} encountered an error
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{this.state.message}</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={this.handleReset}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset Workspace
          </Button>
        </Alert>
      );
    }

    return this.props.children;
  }
}
