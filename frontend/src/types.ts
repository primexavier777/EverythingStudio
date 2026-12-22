export interface StudioStatus {
  ok?: boolean;
  services?: Record<string, boolean>;
  telemetry?: {
    gpuName?: string;
    vramUsedGb?: number;
    vramTotalGb?: number;
    ramPercent?: number;
    cpuPercent?: number;
  };
}

export interface StudioAgent {
  name: string;
  title?: string;
  description?: string;
  enabled?: boolean;
  hidden?: boolean;
}
