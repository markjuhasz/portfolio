<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    open: boolean;
    reason?: string;
  }>(),
  {
    open: false,
    reason: '',
  },
);

const emit = defineEmits<{
  close: [];
  goToLogin: [];
}>();

const reasonLabel = computed(() => props.reason || 'to continue in the club.');
</script>

<template>
  <Teleport to="body">
    <Transition name="auth-modal-fade">
      <div v-if="open" class="auth-modal__backdrop" role="presentation" @click="emit('close')">
        <section
          class="surface-card auth-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          @click.stop
        >
          <header class="auth-modal__header">
            <p class="eyebrow">Members only</p>
            <h2 id="auth-modal-title" class="serif auth-modal__title">
              Register using your Nickname and password
            </h2>
          </header>

          <p class="auth-modal__copy">
            You need to be logged in {{ reasonLabel }}
            This helps the club keep votes and suggestions fair for everyone.
          </p>

          <div class="auth-modal__actions">
            <button type="button" class="secondary-button" @click="emit('close')">
              Maybe later
            </button>
            <button
              type="button"
              class="primary-button"
              @click="
                () => {
                  emit('goToLogin');
                  emit('close');
                }
              "
            >
              Login/Signup
            </button>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.auth-modal__backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(17, 14, 12, 0.52);
}

.auth-modal {
  width: min(28rem, 100%);
  padding: 1.25rem 1.35rem 1.1rem;
  display: grid;
  gap: 0.9rem;
  background: var(--color-bg);
}

.auth-modal__header {
  display: grid;
  gap: 0.35rem;
}

.auth-modal__title {
  margin: 0;
  font-size: clamp(1.4rem, 3vw, 1.9rem);
}

.auth-modal__copy {
  margin: 0;
  font-size: 0.95rem;
  line-height: 1.5;
  color: var(--color-muted);
}

.auth-modal__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.6rem;
  margin-top: 0.25rem;
}

.auth-modal-fade-enter-active,
.auth-modal-fade-leave-active {
  transition: opacity 160ms ease;
}

.auth-modal-fade-enter-from,
.auth-modal-fade-leave-to {
  opacity: 0;
}

@media (max-width: 640px) {
  .auth-modal {
    padding: 1rem 1.05rem 0.95rem;
  }

  .auth-modal__actions {
    flex-direction: column-reverse;
    align-items: stretch;
  }
}
</style>

