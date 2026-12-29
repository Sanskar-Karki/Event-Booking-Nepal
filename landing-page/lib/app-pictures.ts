// Screens of the venue app with its sample data, taken at double size. Take them again when the app changes its look.
import accountsDeskDark from "@/assets/app/accounts-desk-dark.webp";
import accountsDeskLight from "@/assets/app/accounts-desk-light.webp";
import accountsPhoneDark from "@/assets/app/accounts-phone-dark.webp";
import accountsPhoneLight from "@/assets/app/accounts-phone-light.webp";
import bookingDark from "@/assets/app/booking-panel-dark.webp";
import bookingLight from "@/assets/app/booking-panel-light.webp";
import calendarDeskDark from "@/assets/app/calendar-desk-dark.webp";
import calendarDeskLight from "@/assets/app/calendar-desk-light.webp";
import calendarPadDark from "@/assets/app/calendar-pad-dark.webp";
import calendarPadLight from "@/assets/app/calendar-pad-light.webp";
import calendarPhoneDark from "@/assets/app/calendar-phone-dark.webp";
import calendarPhoneLight from "@/assets/app/calendar-phone-light.webp";
import advanceDark from "@/assets/app/story-advance-dark.webp";
import advanceLight from "@/assets/app/story-advance-light.webp";
import billDark from "@/assets/app/story-bill-dark.webp";
import billLight from "@/assets/app/story-bill-light.webp";
import dayDark from "@/assets/app/story-day-dark.webp";
import dayLight from "@/assets/app/story-day-light.webp";
import holdDark from "@/assets/app/story-hold-dark.webp";
import holdLight from "@/assets/app/story-hold-light.webp";
import kitchenDark from "@/assets/app/story-kitchen-dark.webp";
import kitchenLight from "@/assets/app/story-kitchen-light.webp";
import profitDark from "@/assets/app/story-profit-dark.webp";
import profitLight from "@/assets/app/story-profit-light.webp";
import profitLoss from "@/assets/app/paper-pl.webp";
import receipt from "@/assets/app/paper-receipt.webp";

export const app = {
  calendar: {
    desk: { light: calendarDeskLight, dark: calendarDeskDark },
    pad: { light: calendarPadLight, dark: calendarPadDark },
    phone: { light: calendarPhoneLight, dark: calendarPhoneDark },
  },
  accounts: { desk: { light: accountsDeskLight, dark: accountsDeskDark }, phone: { light: accountsPhoneLight, dark: accountsPhoneDark } },
  booking: { light: bookingLight, dark: bookingDark },
  story: {
    day: { light: dayLight, dark: dayDark },
    hold: { light: holdLight, dark: holdDark },
    advance: { light: advanceLight, dark: advanceDark },
    kitchen: { light: kitchenLight, dark: kitchenDark },
    bill: { light: billLight, dark: billDark },
    profit: { light: profitLight, dark: profitDark },
  },
  // on paper there is only one look
  paper: { profitLoss, receipt },
};
