/** Quick reactions on stories (sent to the owner as a message). */
export const STORY_REACTIONS = ['❤️', '😂', '😮', '😢', '👏', '🔥'] as const;
export type StoryReaction = (typeof STORY_REACTIONS)[number];
