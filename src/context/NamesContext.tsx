import { createContext, useContext } from 'react';

/** Who and what an id stands for. The small pieces in the kit only need this. */
export interface Names {
  personName: (id?: string | null) => string;
  photoOf: (id?: string | null) => string | null;
  unitTag: (id?: string | null) => { name: string; slot: number } | undefined;
}

export const NamesContext = createContext<Names>({ personName: () => 'Someone', photoOf: () => null, unitTag: () => undefined });
export const useNames = () => useContext(NamesContext);

/** True inside a screen that still shows example data on a real company. */
export const ExampleContext = createContext(false);
