import type { SerializedDrawing } from '../Drawing';
import { MeasureBox } from './MeasureBox';

/**
 * The Date & Price Range drawing — a draggable box labelled with the price delta and/or
 * the date delta. Each line is toggled in settings (`showPrice` / `showDate`), so this one
 * tool covers price-only, date-only, and combined ranges.
 */
export class DatePriceRange extends MeasureBox {
    readonly type = 'datepricerange' as const;
}


export class PriceRange extends MeasureBox {
    readonly type = 'pricerange' as const;
    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        const fresh = !init.props;
        super(init);
        if (fresh) this.showDate = this.showVolume = false;
    }
    override axes(): { price: boolean; time: boolean } {
        return { price: true, time: false };
    }
}


export class DateRange extends MeasureBox {
    readonly type = 'daterange' as const;
    constructor(init: Partial<SerializedDrawing> & { paneId: string }) {
        const fresh = !init.props;
        super(init);
        if (fresh) this.showPrice = false;
    }
    override axes(): { price: boolean; time: boolean } {
        return { price: false, time: true };
    }
}
