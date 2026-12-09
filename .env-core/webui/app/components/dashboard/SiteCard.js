"use client";

import useSiteCard from "./card/useSiteCard";
import CompactRow from "./card/CompactRow";
import GridCard from "./card/GridCard";
import WideCard from "./card/WideCard";

// One site on the Sites page, in the layout picked in Display (variant): "comfortable"
// (wide), "grid" or "compact". The shared state and pieces come from useSiteCard.
export default function SiteCard(props) {
	const card = useSiteCard(props);
	if (props.variant === "compact") return <CompactRow card={card} />;
	if (props.variant === "grid") return <GridCard card={card} />;
	return <WideCard card={card} />;
}
