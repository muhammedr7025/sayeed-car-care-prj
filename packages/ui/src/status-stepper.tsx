import { JOB_STATUSES, type JobStatus } from "@sayyed/types";
import { cx } from "./cx";

/**
 * The job status stepper (PRD §8.6). ARRIVED sits before IN_PROGRESS — the
 * before-photo gate (non-negotiable #2) lives on that step boundary.
 * Customer Portal is English-first (PRD §13), so these labels are literal here.
 */
const STATUS_LABELS: Record<JobStatus, string> = {
  ASSIGNED: "Assigned",
  EN_ROUTE: "En route",
  ARRIVED: "Arrived",
  IN_PROGRESS: "In progress",
  ADDITIONAL_WORK: "Additional work",
  COMPLETED: "Completed",
};

export interface StatusStepperProps {
  current: JobStatus;
  className?: string;
}

export function StatusStepper({ current, className }: StatusStepperProps) {
  const currentIndex = JOB_STATUSES.indexOf(current);
  return (
    <ol className={cx("scc-stepper", className)} aria-label="Job status">
      {JOB_STATUSES.map((status, index) => (
        <li
          key={status}
          className={cx(
            "scc-stepper__step",
            index < currentIndex && "is-complete",
            index === currentIndex && "is-current"
          )}
          aria-current={index === currentIndex ? "step" : undefined}
        >
          {STATUS_LABELS[status]}
        </li>
      ))}
    </ol>
  );
}
