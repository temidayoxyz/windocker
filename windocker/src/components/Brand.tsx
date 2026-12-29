import logo from "@/assets/brand/windocker-app.png";
export default function Brand({ className = "" }) {
  return (
    <a href="/windocker/" className={"brand " + className}>
      <img width="34" height="34" src={logo.src} alt="" />
      Windocker
    </a>
  );
}
