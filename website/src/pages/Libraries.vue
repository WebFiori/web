<script setup lang="ts">
import { standardLibraries, addons, type WebFioriPackage } from '../data/packages'

const sections: { title: string; intro: string; items: WebFioriPackage[] }[] = [
  {
    title: 'Standard Libraries',
    intro: 'WebFiori is composed of independent, reusable libraries that can be used standalone or together.',
    items: standardLibraries,
  },
  {
    title: 'Add-ons',
    intro: 'Optional libraries with their own release cycle. They are not part of a framework release.',
    items: addons,
  },
]
</script>

<template>
  <v-container class="py-12">
    <template v-for="(section, index) in sections" :key="section.title">
      <component :is="index === 0 ? 'h1' : 'h2'" :class="[index === 0 ? 'text-h3' : 'text-h4 mt-12', 'font-weight-bold mb-2']">
        {{ section.title }}
      </component>
      <p class="text-medium-emphasis mb-8">{{ section.intro }}</p>
      <v-row>
        <v-col v-for="lib in section.items" :key="lib.slug" cols="12" sm="6" md="4">
          <v-card height="100%" variant="outlined" class="pa-4">
            <v-card-title class="px-0">{{ lib.name }}</v-card-title>
            <v-card-text class="px-0">{{ lib.description }}</v-card-text>
            <v-card-actions class="px-0">
              <v-btn :href="`https://github.com/${lib.repo}`" target="_blank" variant="text" color="primary" size="small" prepend-icon="mdi-github">
                GitHub
              </v-btn>
              <v-btn :href="`https://packagist.org/packages/${lib.composer}`" target="_blank" variant="text" color="secondary" size="small" prepend-icon="mdi-package-variant">
                Packagist
              </v-btn>
            </v-card-actions>
          </v-card>
        </v-col>
      </v-row>
    </template>
  </v-container>
</template>
