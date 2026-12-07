export interface PageHeading {
  level: number;
  text: string;
}

export interface FormFieldInfo {
  id: string;
  tagName: string;
  type: string;
  label: string;
  required: boolean;
  value: string;
  placeholder: string;
  selector: string;
}

export interface SemanticPageSnapshot {
  title: string;
  url: string;
  headings: PageHeading[];
  mainTextSummary: string[];
  fields: FormFieldInfo[];
}