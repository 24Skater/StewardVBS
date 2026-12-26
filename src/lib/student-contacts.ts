/**
 * A child's contacts live in two places: the fields on the student form (also
 * filled by CSV import), and the lists staff manage from the profile. The lists
 * win. Without one, the form's contact is used, as the reports already do.
 */

type EmergencyContact = {
  id: string | number;
  name: string;
  relationship: string | null;
  phone: string | null;
  altPhone: string | null;
  fromForm?: true;
};

type Parent = {
  id: string | number;
  name: string;
  relationship: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
  canPickup: boolean;
  fromForm?: true;
};

/** Always marked, so nobody removed from a list comes back without a reason. */
const FROM_FORM = { id: "from-form", fromForm: true } as const;

export function emergencyContactsOf(student: {
  emergencyContacts: EmergencyContact[];
  emergencyContact: string | null;
  emergencyPhone: string | null;
  emergencyRelationship: string | null;
}): EmergencyContact[] {
  if (student.emergencyContacts.length > 0) return student.emergencyContacts;
  if (!student.emergencyContact && !student.emergencyPhone) return [];
  return [
    {
      ...FROM_FORM,
      name: student.emergencyContact ?? "Name not given",
      relationship: student.emergencyRelationship,
      phone: student.emergencyPhone,
      altPhone: null,
    },
  ];
}

export function parentsOf(student: {
  parents: Parent[];
  parentName: string | null;
  parentPhone: string | null;
  parentEmail: string | null;
}): Parent[] {
  if (student.parents.length > 0) return student.parents;
  if (!student.parentName && !student.parentPhone && !student.parentEmail) return [];
  return [
    {
      ...FROM_FORM,
      name: student.parentName ?? "Name not given",
      relationship: null,
      phone: student.parentPhone,
      email: student.parentEmail,
      isPrimary: false,
      // The form does not ask, so never claim somebody may collect the child.
      canPickup: false,
    },
  ];
}
