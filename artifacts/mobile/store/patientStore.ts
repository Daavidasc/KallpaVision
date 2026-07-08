export type PatientData = {
  dni: string;
  fullName: string;
  age: string;
  sex: "F" | "M" | "O" | "";
  postaId: string;
  medicoId: string;
};

let _patient: PatientData | null = null;

export const patientStore = {
  get: () => _patient,
  set: (patient: PatientData) => {
    _patient = patient;
  },
  clear: () => {
    _patient = null;
  },
};
