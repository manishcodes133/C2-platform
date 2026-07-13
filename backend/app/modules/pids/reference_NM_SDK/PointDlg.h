#pragma once


// CPointDlg dialog

class CPointDlg : public CDialog
{
	DECLARE_DYNAMIC(CPointDlg)

public:
	CPointDlg(TCHAR* pTitle, int nDevice, int nPoint, CWnd* pParent = NULL);   // standard constructor
	virtual ~CPointDlg();

// Dialog Data
	enum { IDD = IDD_POINT };

protected:
	virtual void DoDataExchange(CDataExchange* pDX);    // DDX/DDV support

	DECLARE_MESSAGE_MAP()
public:
	CString m_szTitle;
	int m_nDevice;
	CSpinButtonCtrl m_spnDevice;
	int GetDevice(void) { return m_nDevice; }
	int m_nPoint;
	CSpinButtonCtrl m_spnPoint;
	int GetPoint(void) { return m_nPoint; }
	virtual BOOL OnInitDialog();
};
