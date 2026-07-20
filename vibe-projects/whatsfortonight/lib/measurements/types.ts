export type MeasurementFamily =
  | 'mass'
  | 'volume'
  | 'count'
  | 'temperature'
  | 'unknown';

export type MeasurementSpan = {
  start: number;
  end: number;
  raw: string;
  quantity: number;
  unitRaw: string;
};

export type ConvertMeasurementResult = {
  quantity: number;
  unit: string;
  approximate?: boolean;
};
