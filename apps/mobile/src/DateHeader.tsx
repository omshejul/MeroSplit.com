import React from 'react';
import { SectionHeading } from './SectionHeading';

export default function DateHeader({ children }: { children: string }) {
  return <SectionHeading>{children}</SectionHeading>;
}
