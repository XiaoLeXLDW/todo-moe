import { router } from 'expo-router';
import { DailyReviewScreen } from '@/components/daily-review-modal';
import { MoeCelebration } from '@/moe/MoeCelebration';
import { MoeCompletionFeedbackHost } from '@/moe/MoeCompletionFeedback';

export default function DailyReviewRoute() {
  return (
    <MoeCompletionFeedbackHost>
      <DailyReviewScreen
        onClose={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/review-tab');
        }}
      />
      <MoeCelebration />
    </MoeCompletionFeedbackHost>
  );
}
