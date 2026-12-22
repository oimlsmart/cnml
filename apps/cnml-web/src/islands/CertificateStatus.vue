<script setup lang="ts">
import { ref, onMounted, computed } from "vue";

interface StatusCertificate {
  id?: number | string;
  number?: string | null;
  recommendation?: string | null;
  status?: string | null;
  issuer?: string | null;
  year?: string | number | null;
}

interface StatusPayload {
  schema?: string;
  certificateId?: string;
  status?: string;
  checkedAt?: string;
  source?: string;
  note?: string;
  certificate?: StatusCertificate;
}

const certificateId = ref("");
const loading = ref(false);
const errorMessage = ref("");
const payload = ref<StatusPayload | null>(null);

const statusLabel = computed(() => {
  const raw = (payload.value?.status ?? "unknown").toLowerCase();
  if (raw === "valid") return "Valid";
  if (raw === "revoked") return "Revoked";
  if (raw === "expired") return "Expired";
  return "Unknown";
});

const statusClass = computed(() => {
  const s = statusLabel.value;
  if (s === "Valid") return "cnml-callout--success";
  if (s === "Revoked") return "cnml-callout--error";
  return "cnml-callout--warning";
});

const certificateLinks = computed(() => {
  const links: Array<{ href: string; label: string }> = [];
  const cert = payload.value?.certificate;
  if (cert?.id !== undefined && cert?.id !== null) {
    links.push({
      href: `https://certificates.oimlsmart.org/v1/certificates/${encodeURIComponent(String(cert.id))}`,
      label: "Certificate API record",
    });
  }
  if (payload.value?.source === "cnml-demo") {
    links.push({
      href: `https://www.oimlsmart.org/cnml/passport/${encodeURIComponent(certificateId.value)}`,
      label: "CNML passport",
    });
  }
  return links;
});

async function loadStatus() {
  if (!certificateId.value) return;
  loading.value = true;
  errorMessage.value = "";
  payload.value = null;
  try {
    const url = `/cnml/api/status/${encodeURIComponent(certificateId.value)}.json`;
    const res = await fetch(url, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`Status service returned HTTP ${res.status}`);
    payload.value = (await res.json()) as StatusPayload;
  } catch (e) {
    errorMessage.value = e instanceof Error ? e.message : "Unable to load certificate status";
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  const params = new URLSearchParams(window.location.search);
  certificateId.value = params.get("certificate") ?? params.get("cert") ?? "";
  void loadStatus();
});
</script>

<template>
  <section
    v-if="certificateId"
    class="cnml-card mt-6"
    aria-labelledby="certificate-status-heading"
  >
    <h2 id="certificate-status-heading" class="cnml-section-title">Certificate status</h2>
    <p class="text-sm text-[var(--ink-muted)] mb-3 font-mono break-all">{{ certificateId }}</p>
    <div v-if="loading" role="status" aria-live="polite" class="text-sm text-[var(--ink-muted)]">
      Checking certificate status…
    </div>
    <div v-else-if="errorMessage" class="cnml-callout cnml-callout--error" role="alert">
      {{ errorMessage }}
    </div>
    <div v-else-if="payload">
      <div class="cnml-callout mb-4" :class="statusClass" role="status">
        <strong>Status:</strong> {{ statusLabel }}
        <span v-if="payload.source" class="text-xs ml-2 opacity-80">(source: {{ payload.source }})</span>
      </div>
      <dl class="grid grid-cols-1 sm:grid-cols-2 gap-y-2 text-sm">
        <dt class="text-[var(--ink-muted)]">Certificate ID</dt>
        <dd>{{ payload.certificateId ?? certificateId }}</dd>
        <template v-if="payload.certificate?.number">
          <dt class="text-[var(--ink-muted)]">Number</dt>
          <dd>{{ payload.certificate.number }}</dd>
        </template>
        <template v-if="payload.certificate?.recommendation">
          <dt class="text-[var(--ink-muted)]">Recommendation</dt>
          <dd>{{ payload.certificate.recommendation }}</dd>
        </template>
        <template v-if="payload.certificate?.issuer">
          <dt class="text-[var(--ink-muted)]">Issuing authority</dt>
          <dd>{{ payload.certificate.issuer }}</dd>
        </template>
        <template v-if="payload.certificate?.year">
          <dt class="text-[var(--ink-muted)]">Year</dt>
          <dd>{{ payload.certificate.year }}</dd>
        </template>
        <template v-if="payload.checkedAt">
          <dt class="text-[var(--ink-muted)]">Checked at</dt>
          <dd>{{ payload.checkedAt }}</dd>
        </template>
      </dl>
      <p v-if="payload.note" class="text-sm text-[var(--ink-muted)] mt-3">{{ payload.note }}</p>
      <div v-if="certificateLinks.length" class="flex flex-wrap gap-4 mt-4 text-sm">
        <a
          v-for="link in certificateLinks"
          :key="link.href"
          :href="link.href"
          class="text-[var(--accent)] underline"
        >{{ link.label }}</a>
      </div>
    </div>
  </section>
</template>
