import { StudioRailList } from '../../studio/components/StudioRailList.jsx';

/** Presentation-specific adapter, retaining the existing editor API. */
export function SlideRailList({ studio }) {
  return <StudioRailList
    items={studio.outline.slides}
    selectedIndex={studio.selectedSlide}
    onSelect={studio.setSelectedSlide}
    onReorder={studio.reorderSlide}
    onDelete={studio.deleteSlide}
    itemLabel="slide"
    minimumItems={2}
  />;
}
