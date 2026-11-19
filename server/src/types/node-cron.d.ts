declare module "node-cron" {
  export interface ScheduleOptions {
    scheduled?: boolean;
    timezone?: string;
  }

  export interface ScheduledTask {
    start: () => this;
    stop: () => this;
    destroy: () => void;
    getStatus: () => string;
  }

  export function schedule(
    cronExpression: string,
    func: () => void | Promise<void>,
    options?: ScheduleOptions
  ): ScheduledTask;

  export function validate(cronExpression: string): boolean;
}
