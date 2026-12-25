import type { FurnitureKey } from './project.ts';

type FieldBase = { key: FurnitureKey | string; label: string; hidden?: boolean };
export type NumberField = FieldBase & {
  type: 'number';
  min: number;
  max: number;
  step: number;
  value: number | '';
  placeholder?: string;
};
export type ToggleField = FieldBase & { type: 'boolean'; value: boolean };
export type SelectField = FieldBase & {
  type: 'select';
  value: string;
  enhance?: boolean;
  options: readonly { value: string; label: string }[];
};
export type ColorField = FieldBase & { type: 'color'; value: string };
export type ActionField = FieldBase & { type: 'action'; value?: undefined };
export type ReadoutField = FieldBase & {
  type: 'readout';
  value: string | number;
  tone?: string;
  note?: string;
};
export type PropertyField =
  | NumberField
  | ToggleField
  | SelectField
  | ColorField
  | ActionField
  | ReadoutField;
