import { revalidatePath } from "next/cache";
import { ClipboardList, Link2, ScrollText, Settings } from "lucide-react";
import { Badge, Button, Card } from "@steward-apps/ui";
import ActionForm from "@/components/ActionForm";
import ConfirmButton from "@/components/ConfirmButton";
import PageHeader from "@/components/PageHeader";
import Section from "@/components/Section";
import { CheckboxField, TextField } from "@/components/form-fields";
import { requireRole } from "@/lib/auth";
import { getSettings, updateSettings, generateWebhookSecret } from "@/lib/settings";
import { isWebAddress } from "@/lib/branding-form";
import { ValidationError } from "@/lib/errors";
import CopyButton from "@/components/CopyButton";
import { currentOrg } from "@/lib/org-resolve";
import { linkBase } from "@/lib/platform-domain";
import { sentenceIfRefused } from "@/lib/team";

async function toggleGoogleForms(formData: FormData) {
  "use server";
  await requireRole("ADMIN");
  
  const enabled = formData.get("enabled") === "true";
  
  await updateSettings({
    googleFormsEnabled: enabled,
  });
  
  revalidatePath("/admin/integrations/google-forms");
}

async function updateGoogleFormsSettings(formData: FormData): Promise<string | undefined> {
  "use server";
  return sentenceIfRefused(async () => {
    await requireRole("ADMIN");
  
    const googleFormsUrl = formData.get("googleFormsUrl")?.toString().trim() || null;
    if (googleFormsUrl && !isWebAddress(googleFormsUrl)) {
      throw new ValidationError("The form's address must start with https://");
    }
    const googleFormsAutoApprove = formData.get("googleFormsAutoApprove") === "on";
  
    await updateSettings({
      googleFormsUrl,
      googleFormsAutoApprove,
    });
  
    revalidatePath("/admin/integrations/google-forms");
  });
}

async function regenerateSecret() {
  "use server";
  await requireRole("ADMIN");
  
  const newSecret = generateWebhookSecret();
  
  await updateSettings({
    googleFormsWebhookSecret: newSecret,
  });
  
  revalidatePath("/admin/integrations/google-forms");
}

export default async function GoogleFormsIntegrationPage() {
  await requireRole("ADMIN");
  const settings = await getSettings();
  
  // Generate webhook URL
  const webhookBase = linkBase((await currentOrg())?.slug);
  const webhookUrl = `${webhookBase ?? ""}/api/webhooks/google-forms`;
  
  // Ensure there's a webhook secret (generate inline without revalidatePath)
  let webhookSecret = settings.googleFormsWebhookSecret;
  if (!webhookSecret) {
    webhookSecret = generateWebhookSecret();
    await updateSettings({
      googleFormsWebhookSecret: webhookSecret,
    });
  }

  // Apps Script code template
  const appsScriptCode = `/**
 * Google Apps Script for Steward VBS Integration
 * 
 * This script sends form submissions to your Steward VBS webhook.
 * 
 * Setup Instructions:
 * 1. Open your Google Form
 * 2. Click the three dots menu → Script editor
 * 3. Delete any existing code and paste this entire script
 * 4. Update the WEBHOOK_URL and WEBHOOK_SECRET below
 * 5. Click "Save" (Ctrl+S or Cmd+S)
 * 6. Run the "createTrigger" function once to set up the trigger
 * 7. Grant permissions when prompted
 */

// ============ CONFIGURATION ============
// Update these values from your Steward VBS admin settings
const WEBHOOK_URL = "${webhookUrl}";
const WEBHOOK_SECRET = "${webhookSecret || "YOUR_SECRET_HERE"}";
// ========================================

/**
 * Run this function ONCE to create the form submit trigger
 */
function createTrigger() {
  // Remove existing triggers first
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(trigger => {
    if (trigger.getHandlerFunction() === 'onFormSubmit') {
      ScriptApp.deleteTrigger(trigger);
    }
  });
  
  // Create new trigger
  ScriptApp.newTrigger('onFormSubmit')
    .forForm(FormApp.getActiveForm())
    .onFormSubmit()
    .create();
    
  Logger.log('Trigger created successfully!');
}

/**
 * This function runs automatically when a form is submitted
 */
function onFormSubmit(e) {
  try {
    const responses = e.response.getItemResponses();
    const formData = {};
    
    // Map form responses to expected fields
    responses.forEach(response => {
      const title = response.getItem().getTitle().toLowerCase();
      const value = response.getResponse();
      
      // Map common field names
      if (title.includes('student') && title.includes('name')) {
        formData.studentName = value;
      } else if (title.includes('parent') && title.includes('name')) {
        formData.parentName = value;
      } else if (title.includes('parent') && title.includes('email')) {
        formData.parentEmail = value;
      } else if (title.includes('parent') && title.includes('phone')) {
        formData.parentPhone = value;
      } else if (title.includes('birth') || title.includes('dob')) {
        formData.dateOfBirth = value;
      } else if (title.includes('grade')) {
        formData.grade = value;
      } else if (title.includes('size') || title.includes('shirt')) {
        formData.size = value;
      } else if (title.includes('category') || title.includes('group') || title.includes('class')) {
        formData.category = value;
      } else if (title.includes('emergency') && title.includes('name')) {
        formData.emergencyContactName = value;
      } else if (title.includes('emergency') && title.includes('phone')) {
        formData.emergencyContactPhone = value;
      } else if (title.includes('emergency') && title.includes('relation')) {
        formData.emergencyContactRelationship = value;
      } else if (title.includes('allerg')) {
        formData.allergies = value;
      } else if (title.includes('medical')) {
        formData.medicalNotes = value;
      } else if (title.includes('note') || title.includes('comment')) {
        formData.notes = value;
      }
    });
    
    // Add timestamp
    formData.timestamp = new Date().toISOString();
    
    // Validate required field
    if (!formData.studentName) {
      Logger.log('Error: Student name is required');
      return;
    }
    
    // Send to webhook
    const options = {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'x-webhook-secret': WEBHOOK_SECRET
      },
      payload: JSON.stringify(formData),
      muteHttpExceptions: true
    };
    
    const response = UrlFetchApp.fetch(WEBHOOK_URL, options);
    const responseCode = response.getResponseCode();
    const responseBody = response.getContentText();
    
    if (responseCode === 200) {
      Logger.log('Success: ' + responseBody);
    } else {
      Logger.log('Error (' + responseCode + '): ' + responseBody);
    }
    
  } catch (error) {
    Logger.log('Error: ' + error.toString());
  }
}

/**
 * Test function - manually test the webhook connection
 */
function testWebhook() {
  const testData = {
    studentName: "Test Student",
    parentName: "Test Parent",
    parentEmail: "test@example.com",
    timestamp: new Date().toISOString()
  };
  
  const options = {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-webhook-secret': WEBHOOK_SECRET
    },
    payload: JSON.stringify(testData),
    muteHttpExceptions: true
  };
  
  const response = UrlFetchApp.fetch(WEBHOOK_URL, options);
  Logger.log('Response: ' + response.getContentText());
}`;

  return (
    <div className="space-y-6">
      <PageHeader
        level="h2"
        title="Google Forms Integration"
        description="Parents fill in your Google Form, and each child appears here as a student."
      />

      <Card className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-6">
        <p className="flex items-center gap-3 text-foreground">
          <Badge variant={settings.googleFormsEnabled ? "success" : "secondary"}>
            {settings.googleFormsEnabled ? "On" : "Off"}
          </Badge>
          {settings.googleFormsEnabled ? "Registrations are coming in." : "No registrations are accepted."}
        </p>
        <form action={toggleGoogleForms}>
          <input type="hidden" name="enabled" value={String(!settings.googleFormsEnabled)} />
          <Button type="submit" variant={settings.googleFormsEnabled ? "outline" : "primary"} className="min-h-11">
            {settings.googleFormsEnabled ? "Turn Off" : "Turn On"}
          </Button>
        </form>
      </Card>

      {settings.googleFormsEnabled && (
        <>
          <Section title="Registration Form" icon={Settings}>
            <ActionForm action={updateGoogleFormsSettings} submitLabel="Save Settings">
              <TextField
                name="googleFormsUrl"
                label="Google Form Address"
                type="url"
                defaultValue={settings.googleFormsUrl ?? ""}
                placeholder="https://docs.google.com/forms/d/e/..."
                helpText="The Register Now button on your home page opens this"
              />
              <CheckboxField
                name="googleFormsAutoApprove"
                label="Auto-approve registrations (students are immediately active)"
                defaultChecked={settings.googleFormsAutoApprove}
              />
            </ActionForm>
          </Section>

          <Section title="Connection" icon={Link2}>
            <div className="space-y-6">
              <CopyField name="webhookUrl" label="Webhook URL" value={webhookUrl} />
              {!webhookBase && (
                <p className="text-sm text-danger">
                  This is only the path. Set NEXTAUTH_URL to your site&apos;s address, then reload.
                </p>
              )}
              <CopyField name="webhookSecret" label="Webhook Secret" value={webhookSecret} />
              <ConfirmButton
                action={regenerateSecret}
                confirmMessage="Make a new secret? Registrations stop until you paste the new script into your Google Form."
              >
                Regenerate Secret
              </ConfirmButton>
            </div>
          </Section>

          <Section title="Setup Instructions" icon={ClipboardList}>
            <ol className="list-decimal space-y-3 pl-5 text-sm text-foreground">
              <li>
                Create a Google Form. Use questions named like these, so each answer lands in the right place:{" "}
                {QUESTIONS.join(", ")}.
              </li>
              <li>In the form, open the three dots menu (⋮) and choose Script editor.</li>
              <li>Delete any code there, paste the script below, and save.</li>
              <li>Choose createTrigger from the function list, select Run, and grant the permissions it asks for.</li>
              <li>Send a test answer. The student should appear here within a few seconds.</li>
            </ol>
          </Section>

          <Section title="Google Apps Script" icon={ScrollText}>
            <CopyButton text={appsScriptCode} label="Copy Script" />
            {/* Focusable, so the arrow keys can scroll it. */}
            <pre
              tabIndex={0}
              aria-label="The script"
              className="mt-4 max-h-96 overflow-auto rounded-md border border-border bg-background p-4 text-xs text-foreground"
            >
              <code>{appsScriptCode}</code>
            </pre>
          </Section>
        </>
      )}
    </div>
  );
}

/** The script finds the answer by these words in the question. */
const QUESTIONS = [
  "Student Name",
  "Parent Name",
  "Parent Email",
  "Parent Phone",
  "Date of Birth",
  "Grade",
  "T-Shirt Size",
  "Category",
  "Emergency Contact Name",
  "Emergency Contact Phone",
  "Emergency Contact Relationship",
  "Allergies",
  "Medical Notes",
];

function CopyField({ name, label, value }: { name: string; label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <TextField name={name} label={label} value={value} readOnly className="min-w-0 flex-1" />
      <CopyButton text={value} label="Copy" what={label} />
    </div>
  );
}
