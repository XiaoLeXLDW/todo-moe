import { MOE_VISUAL } from '@/moe/visual-system';
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Folder } from 'lucide-react-native';
import { projectMatchesAreaFilterSelection, tFallback } from '@mindwtr/core';
import type { Area, AreaFilterSelection, Project } from '@mindwtr/core';

import type { ThemeColors } from '@/hooks/use-theme-colors';
import { MoeStatusSwipeRow } from '@/moe/MoeStatusSwipeRow';

/**
 * Projects parked in the same bucket as the screen's tasks. Someday and Waiting
 * are the two GTD buckets a whole project can sit in, and both screens listed
 * them with the same swipe-to-reactivate row — down to the stylesheet.
 */
export function selectDeferredProjects(
  projects: Project[],
  status: 'someday' | 'waiting',
  resolvedAreaFilter: AreaFilterSelection,
  areaById: Map<string, Area>,
): Project[] {
  return [...projects]
    .filter((project) => (
      !project.deletedAt
      && project.status === status
      && projectMatchesAreaFilterSelection(project, resolvedAreaFilter, areaById)
    ))
    .sort((a, b) => {
      const aOrder = Number.isFinite(a.order) ? (a.order as number) : Number.POSITIVE_INFINITY;
      const bOrder = Number.isFinite(b.order) ? (b.order as number) : Number.POSITIVE_INFINITY;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.title.localeCompare(b.title);
    });
}

export interface DeferredProjectsSectionProps {
  projects: Project[];
  areaById: Map<string, Area>;
  themeColors: ThemeColors;
  selectionMode?: boolean;
  t: (key: string) => string;
  onActivateProject: (projectId: string) => void;
  onOpenProject: (projectId: string) => void;
}

/** Renders nothing when there is nothing deferred, so callers can pass it straight to a list header. */
export function DeferredProjectsSection({
  projects,
  areaById,
  themeColors: tc,
  selectionMode,
  t,
  onActivateProject,
  onOpenProject,
}: DeferredProjectsSectionProps) {
  if (projects.length === 0) return null;

  return (
    <View style={[styles.projectSection, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
      <Text style={[styles.sectionLabel, { color: tc.secondaryText }]}>
        {tFallback(t, 'projects.title', 'Projects')}
      </Text>
      {projects.map((project) => {
        const projectArea = project.areaId ? areaById.get(project.areaId) : undefined;
        return (
          <MoeStatusSwipeRow
            key={project.id}
            tc={tc}
            disabled={selectionMode}
            restore={{ label: t('projects.reactivate'), onPress: () => onActivateProject(project.id) }}
          >
            <TouchableOpacity delayPressIn={0}
              style={[styles.projectRow, { borderColor: tc.border, backgroundColor: tc.cardBg }]}
              onPress={() => onOpenProject(project.id)}
            >
              <Folder size={18} color={project.color || tc.secondaryText} />
              <View style={styles.projectText}>
                <Text style={[styles.projectTitle, { color: tc.text }]} numberOfLines={1}>
                  {project.title}
                </Text>
                {projectArea && (
                  <Text style={[styles.projectMeta, { color: tc.secondaryText }]} numberOfLines={1}>
                    {projectArea.name}
                  </Text>
                )}
              </View>
            </TouchableOpacity>
          </MoeStatusSwipeRow>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  projectSection: {
    borderWidth: 1,
    borderRadius: MOE_VISUAL.cardRadius,
    padding: 12,
    marginBottom: 12,
    gap: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  projectRow: {
    borderWidth: 1,
    borderRadius: MOE_VISUAL.fieldRadius,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  projectText: {
    flex: 1,
  },
  projectTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  projectMeta: {
    fontSize: 12,
    marginTop: 2,
  },
});
