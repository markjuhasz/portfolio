<script setup lang="ts">
import type { Cycle, Profile } from '~/shared/types';

const props = defineProps<{
  cycle: Cycle;
  users: Profile[];
}>();

const hostUserId = ref(props.cycle.hostUserId || props.users[0]?.id || '');
const deadlineDate = ref(props.cycle.milestones.find(item => item.type === 'deadline')?.milestoneDate?.slice(0, 10) || '');
const theme = ref(props.cycle.theme || '');
const locationText = ref(props.cycle.locationText || '');
const message = ref('');

async function saveCycle() {
  await $fetch(`/api/admin/cycles/${props.cycle.id}`, {
    method: 'PATCH',
    body: {
      deadlineDate: deadlineDate.value,
      theme: theme.value,
      locationText: locationText.value,
    },
  });

  await $fetch(`/api/admin/cycles/${props.cycle.id}/host`, {
    method: 'PATCH',
    body: {
      hostUserId: hostUserId.value,
    },
  });

  message.value = 'Admin updates validated in mock mode.';
}
</script>

<template>
  <section class="admin-editor surface-card">
    <div class="admin-editor__header">
      <div>
        <p class="eyebrow">Owner tools</p>
        <h2 class="serif admin-editor__title">Adjust cycle controls</h2>
      </div>
      <span>{{ message }}</span>
    </div>

    <div class="admin-editor__grid">
      <label class="admin-editor__field">
        <span>Host override</span>
        <select v-model="hostUserId">
          <option v-for="user in users" :key="user.id" :value="user.id">
            {{ user.displayName }}
          </option>
        </select>
      </label>

      <label class="admin-editor__field">
        <span>Deadline</span>
        <input v-model="deadlineDate" type="date" />
      </label>

      <label class="admin-editor__field">
        <span>Theme</span>
        <input v-model="theme" type="text" placeholder="Meeting theme" />
      </label>

      <label class="admin-editor__field">
        <span>Location</span>
        <input v-model="locationText" type="text" placeholder="Location" />
      </label>
    </div>

    <button class="primary-button" type="button" @click="saveCycle">Save owner changes</button>
  </section>
</template>

<style scoped>
.admin-editor {
  padding: 1.25rem;
}

.admin-editor__header {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  align-items: flex-start;
  margin-bottom: 1rem;
}

.admin-editor__title {
  margin: 0;
  font-size: clamp(1.5rem, 3vw, 2.25rem);
}

.admin-editor__grid {
  display: grid;
  gap: 1rem;
  margin-bottom: 1rem;
}

.admin-editor__field {
  display: grid;
  gap: 0.45rem;
}

.admin-editor__field input,
.admin-editor__field select {
  border: 1px solid rgba(22, 18, 15, 0.14);
  border-radius: 0.9rem;
  background: rgba(255, 255, 255, 0.5);
  padding: 0.8rem 0.95rem;
}

@media (min-width: 760px) {
  .admin-editor__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

