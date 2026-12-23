/** Shown wherever people upload. Klarity has no HIPAA agreements: see docs/COMPLIANCE.md. */
export function PatientDataNote() {
  return (
    <p className="mt-2 text-[11px] leading-4 text-muted">
      Don&apos;t upload anything that identifies patients or study participants. Remove names, dates of birth and record
      numbers first. Klarity isn&apos;t approved for protected health information.
    </p>
  );
}
