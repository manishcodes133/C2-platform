import { useAlertStore } from "../store/alertStore";

export const useAlertActions = () => {
  const update = useAlertStore((s) => s.updateAlert);

  return {
    acknowledge: (id: string) =>
      update(id, { status: "acknowledged" }),

    start: (id: string) =>
      update(id, { status: "in-progress" }),

    resolve: (id: string) =>
      update(id, { status: "resolved" }),
  };
};