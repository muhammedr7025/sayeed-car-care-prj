import type { Meta, StoryObj } from "@storybook/react-vite";
import { StatusStepper } from "./status-stepper";

const meta: Meta<typeof StatusStepper> = {
  title: "Primitives/StatusStepper",
  component: StatusStepper,
  argTypes: {
    current: {
      control: "select",
      options: ["ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS", "ADDITIONAL_WORK", "COMPLETED"],
    },
  },
};
export default meta;

type Story = StoryObj<typeof StatusStepper>;

export const EnRoute: Story = { args: { current: "EN_ROUTE" } };
export const Arrived: Story = { args: { current: "ARRIVED" } };
export const InProgress: Story = { args: { current: "IN_PROGRESS" } };
export const Completed: Story = { args: { current: "COMPLETED" } };
