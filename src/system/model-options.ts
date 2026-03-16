import type { AvailableModelOption } from "../../shared/protocol";

export interface ModelOption {
  value: string;
  label: string;
}

export function buildModelOptions(models: readonly AvailableModelOption[]): ModelOption[] {
  return [
    {
      value: "",
      label: "Model",
    },
    ...models.map((model) => ({
      value: model.id,
      label: `${model.label} (${model.runtime})`,
    })),
  ];
}
