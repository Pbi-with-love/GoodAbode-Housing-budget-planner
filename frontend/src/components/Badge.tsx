import "./Badge.css";

type BadgeVariant = "type" | "within" | "over" | "amenity";

type BadgeProps = {
  variant: BadgeVariant;
  label: string;
};

export default function Badge({ variant, label }: BadgeProps) {
  return <span className={`badge badge--${variant}`}>{label}</span>;
}
