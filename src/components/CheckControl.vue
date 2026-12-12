<template>
  <span :class="checkWrapperClass">
    <input
      v-model="checked"
      type="checkbox"
      :class="checkInputClass"
      v-bind="$attrs"
    />
    <span
      :class="checkMarkClass"
      aria-hidden="true"
    >
      <AppIcon
        name="check"
        :size="12"
      />
    </span>
  </span>
</template>

<script setup>
import AppIcon from './AppIcon.vue';
import { checkInputClass, checkMarkClass, checkWrapperClass } from './ui.js';

defineOptions({ inheritAttrs: false });
const checked = defineModel({ type: Boolean, required: true });
</script>
