import { Link } from "react-router-dom";
import "./CtaBanner.css";

type CtaBannerProps = {
  title: string;
  text: string;
  buttonLabel: string;
  buttonHref: string;
};

export default function CtaBanner({
  title,
  text,
  buttonLabel,
  buttonHref,
}: CtaBannerProps) {
  return (
    <div className="cta-banner">
      <div className="cta-banner__title">{title}</div>
      <p className="cta-banner__text">{text}</p>
      <Link to={buttonHref} className="cta-banner__btn">
        {buttonLabel}
      </Link>
    </div>
  );
}
