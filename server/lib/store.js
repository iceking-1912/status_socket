// Simple in-memory appointment store
const clinics = new Map();

function seedClinic(clinicId) {
  const key = String(clinicId);
  if (clinics.has(key)) return clinics.get(key);
  const list = [
    { id: 1, patientName: 'Alice', time: '09:00', status: 'scheduled' },
    { id: 2, patientName: 'Bob', time: '09:30', status: 'scheduled' },
    { id: 3, patientName: 'Charlie', time: '10:00', status: 'checked_in' },
  ];
  clinics.set(key, list);
  return list;
}

function getAppointments(clinicId) {
  const key = String(clinicId);
  if (!clinics.has(key)) return [];
  return clinics.get(key).slice();
}

function updateAppointment(clinicId, id, status) {
  const key = String(clinicId);
  if (!clinics.has(key)) return null;
  const list = clinics.get(key);
  const idx = list.findIndex(a => a.id === id);
  if (idx === -1) return null;
  list[idx] = { ...list[idx], status };
  clinics.set(key, list);
  return list[idx];
}

module.exports = {
  seedClinic,
  getAppointments,
  updateAppointment,
};
