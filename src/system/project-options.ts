export interface ProjectOption {
  value: string;
  label: string;
}

export const NEW_PROJECT_OPTION_VALUE = "__new_project__";

export function buildProjectOptions(projectNames: Iterable<string>): ProjectOption[] {
  const options: ProjectOption[] = [
    {
      value: "",
      label: "Project name",
    },
  ];

  const sortedProjects = [...projectNames].sort((left, right) => left.localeCompare(right));
  for (const project of sortedProjects) {
    options.push({
      value: project,
      label: project,
    });
  }

  options.push({
    value: NEW_PROJECT_OPTION_VALUE,
    label: "New project...",
  });

  return options;
}
