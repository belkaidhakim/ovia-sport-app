export const INITIAL_LOGS = [];

export function logInsuranceAction(entry) {
  try {
    const existing = localStorage.getItem('ovia_insurance_audit_log');
    const logs = existing ? JSON.parse(existing) : INITIAL_LOGS;
    const newEntry = {
      id: `log-${Date.now()}`,
      date: new Date().toISOString(),
      operateur: 'Administrateur',
      ...entry
    };
    logs.unshift(newEntry);
    localStorage.setItem('ovia_insurance_audit_log', JSON.stringify(logs.slice(0, 100)));
  } catch (err) {
    console.warn('Audit log write error:', err);
  }
}
